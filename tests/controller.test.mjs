import test from 'node:test';
import assert from 'node:assert/strict';
import { createTabWorkspaceRuntime } from '../src/controller.js';
import { CONVERSATION, STORAGE_KEY } from '../src/state.js';
import { nativeTabKind } from '../src/native-tabs.js';

function createStorage(initial) {
  const data = new Map(Object.entries(initial ?? {}));
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    read(key) { return data.get(key) ?? null; }
  };
}

function createFakeContext(options = {}) {
  let activePanelId = options.active ?? null;
  let mainEntries = (options.main ?? ['alpha', 'beta', 'gamma']).map(function (item) {
    return typeof item === 'string' ? { options: { key: item } } : item;
  });
  let sidebarEntries = options.sidebar ?? [];
  const layoutListeners = new Set();
  const mainListeners = new Set();
  const sidebarListeners = new Set();
  const localeListeners = new Set();
  const selectCalls = [];
  let registeredMain = [];
  function emitMain() { for (const listener of Array.from(mainListeners)) listener(); }

  const ctx = {
    layout: {
      panelInfo: {
        getSnapshot() { return { activePanelId }; },
        subscribe(listener) {
          layoutListeners.add(listener);
          return function () { layoutListeners.delete(listener); };
        }
      },
      selectPanel(id) {
        selectCalls.push(id);
        activePanelId = id;
        for (const listener of Array.from(layoutListeners)) listener();
      }
    },
    slots: {
      entriesOfSlot(key) {
        if (key === 'main') return mainEntries.concat(registeredMain.map(function (entry) { return entry; }));
        if (key === 'sidebar.panellist') return sidebarEntries;
        return [];
      },
      register(options, component) {
        if (!options || options.name !== 'main' || typeof options.key !== 'string') throw new Error('unsupported fake registration');
        const entry = { options: options, component: component };
        registeredMain.push(entry);
        emitMain();
        let live = true;
        return function () {
          if (!live) return;
          live = false;
          registeredMain = registeredMain.filter(function (item) { return item !== entry; });
          emitMain();
        };
      },
      subscribe(key, listener) {
        const set = key === 'main' ? mainListeners : key === 'sidebar.panellist' ? sidebarListeners : null;
        if (!set) return function () {};
        set.add(listener);
        return function () { set.delete(listener); };
      }
    },
    locale: {
      subscribe(listener) {
        localeListeners.add(listener);
        return function () { localeListeners.delete(listener); };
      }
    }
  };

  return {
    ctx,
    selectCalls,
    get registeredMain() { return registeredMain; },
    emitLayout(id) {
      activePanelId = id;
      for (const listener of Array.from(layoutListeners)) listener();
    },
    emitSlots(kind) {
      const set = kind === 'main' ? mainListeners : sidebarListeners;
      for (const listener of Array.from(set)) listener();
    },
    emitLocale() { for (const listener of Array.from(localeListeners)) listener(); },
    setMain(entries) {
      mainEntries = entries.map(function (item) {
        return typeof item === 'string' ? { options: { key: item } } : item;
      });
    },
    setSidebar(entries) { sidebarEntries = entries; },
    listenerCounts() {
      return [layoutListeners.size, mainListeners.size, sidebarListeners.size, localeListeners.size];
    }
  };
}

function activityRecord(running, extra = {}) {
  return { running, pendingInteraction: undefined, completionUnread: false, completionFailed: false, ...extra };
}

function createActivityContext(options = {}) {
  const fake = createFakeContext(options);
  let list = options.sessionList ?? {
    ids: ['main'],
    byId: { main: { id: 'main', running: options.mainRunning === true, retainedBy: { mainView: 1 } } },
    projectionsBySession: {}
  };
  let statuses = new Map(options.sessionStatuses ?? [['main', activityRecord(options.mainRunning === true)]]);
  const listListeners = new Set();
  const statusListeners = new Set();
  const sessions = {
    list: {
      getSnapshot() { return list; },
      subscribe(listener) { listListeners.add(listener); return function () { listListeners.delete(listener); }; }
    }
  };
  const statusSource = {
    getSnapshot() { return statuses; },
    subscribe(listener) { statusListeners.add(listener); return function () { statusListeners.delete(listener); }; }
  };
  fake.ctx.sessions = sessions;
  fake.ctx.uiSession = { sessionStatus: statusSource };
  fake.ctx.get = function (name) {
    if (name === 'sessions') return sessions;
    if (name === 'uiSession.sessionStatus') return statusSource;
    return undefined;
  };
  function notify(set) { for (const listener of Array.from(set)) listener(); }
  return {
    ...fake,
    get registeredMain() { return fake.registeredMain; },
    setStatus(id, running, extra) {
      const next = new Map(statuses);
      next.set(id, activityRecord(running, extra));
      statuses = next;
      notify(statusListeners);
    },
    deleteStatus(id) {
      const next = new Map(statuses);
      next.delete(id);
      statuses = next;
      notify(statusListeners);
    },
    setSummary(id, patch) {
      const previous = list.byId[id] || { id, retainedBy: {} };
      list = { ...list, ids: list.ids.includes(id) ? list.ids : [...list.ids, id], byId: { ...list.byId, [id]: { ...previous, ...patch, id } } };
      notify(listListeners);
    },
    setMainView(id) {
      const byId = {};
      for (const key of Object.keys(list.byId)) {
        byId[key] = { ...list.byId[key], retainedBy: { ...list.byId[key].retainedBy, mainView: key === id ? 1 : 0 } };
      }
      list = { ...list, byId };
      notify(listListeners);
    },
    setCatalog(parentId, ids) {
      list = { ...list, projectionsBySession: { ...list.projectionsBySession, [parentId]: { values: { subagentCatalog: ids.map(function (item) { return typeof item === 'string' ? { id: item } : item; }) } } } };
      notify(listListeners);
    },
    activityListenerCounts() { return [listListeners.size, statusListeners.size]; }
  };
}

test('restores the saved active panel only after its main slot is registered', () => {
  const storage = createStorage({
    [STORAGE_KEY]: JSON.stringify({ tabs: ['alpha', 'beta'], active: 'beta' })
  });
  const fake = createFakeContext({ main: ['alpha'] });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  assert.deepEqual(runtime.getSnapshot(), {
    tabs: [CONVERSATION, 'alpha', 'beta'], active: CONVERSATION, revision: 0, nativeActions: []
  });

  runtime.start();
  assert.deepEqual(runtime.getSnapshot().active, CONVERSATION);
  assert.deepEqual(fake.selectCalls, []);

  fake.setMain(['alpha', 'beta']);
  fake.emitSlots('main');
  assert.equal(runtime.getSnapshot().active, 'beta');
  assert.deepEqual(fake.selectCalls, ['beta']);
  runtime.stop();
});

test('clicking a left menu panel appends a tab, activates it, and persists', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();

  fake.emitLayout('alpha');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha']);
  assert.equal(runtime.getSnapshot().active, 'alpha');
  assert.deepEqual(JSON.parse(storage.read(STORAGE_KEY)), {
    tabs: [CONVERSATION, 'alpha'], active: 'alpha'
  });

  fake.emitLayout('beta');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'beta']);
  assert.equal(runtime.getSnapshot().active, 'beta');

  fake.emitLayout(null);
  assert.equal(runtime.getSnapshot().active, CONVERSATION);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'beta']);
  runtime.stop();
});

test('chooseTab and closeTab call selectPanel with the right neighbour / conversation fallback', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();

  runtime.chooseTab('alpha');
  assert.deepEqual(fake.selectCalls, ['alpha']);
  assert.equal(runtime.getSnapshot().active, 'alpha');

  fake.emitLayout('beta');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'beta']);

  runtime.closeTab('beta');
  assert.deepEqual(fake.selectCalls, ['alpha', 'alpha']);
  assert.equal(runtime.getSnapshot().active, 'alpha');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha']);

  runtime.closeTab('alpha');
  assert.deepEqual(fake.selectCalls, ['alpha', 'alpha', null]);
  assert.equal(runtime.getSnapshot().active, CONVERSATION);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION]);

  const count = fake.selectCalls.length;
  runtime.closeTab(CONVERSATION);
  assert.equal(fake.selectCalls.length, count);
  runtime.stop();
});

test('closing an inactive tab keeps the current selection without calling selectPanel', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitLayout('alpha');
  fake.emitLayout('beta');
  const before = fake.selectCalls.length;
  runtime.closeTab('alpha');
  assert.equal(fake.selectCalls.length, before);
  assert.equal(runtime.getSnapshot().active, 'beta');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'beta']);
  runtime.stop();
});

test('after the grace period unregistered saved tabs are pruned and active falls back to conversation', () => {
  const storage = createStorage({
    [STORAGE_KEY]: JSON.stringify({ tabs: ['alpha', 'ghost'], active: 'ghost' })
  });
  const fake = createFakeContext({ main: ['alpha'] });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: -1 });
  runtime.start();
  fake.emitSlots('main');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha']);
  assert.equal(runtime.getSnapshot().active, CONVERSATION);
  assert.deepEqual(JSON.parse(storage.read(STORAGE_KEY)), { tabs: [CONVERSATION, 'alpha'], active: CONVERSATION });
  runtime.stop();
});

test('without a grace period, missing panels are kept while live plugins register', () => {
  const storage = createStorage({
    [STORAGE_KEY]: JSON.stringify({ tabs: ['alpha', 'late'], active: 'alpha' })
  });
  const fake = createFakeContext({ main: ['alpha'] });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitSlots('main');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'late']);
  runtime.stop();
});

test('getCatalog follows sidebar order, resolves thunk labels, and adds main-only fallbacks', () => {
  const fake = createFakeContext({
    main: [{ options: { key: 'alpha' } }, { options: { key: 'beta' } }, { options: { key: 'gamma' } }],
    sidebar: [
      { options: { id: 'alpha', label: () => 'Alpha panel', order: 2 }, component: null },
      { options: { id: 'beta', label: 'Beta panel', order: 1 }, component: null },
      { options: { id: 'ghost', label: 'Ghost', order: 0 }, component: null }
    ]
  });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: createStorage(), graceMs: 1000 });
  const catalog = runtime.getCatalog();
  assert.deepEqual(catalog.panelMetadata.map(function (item) { return item.id; }), ['beta', 'alpha']);
  assert.equal(catalog.panelMetadata[1].label, 'Alpha panel');
  assert.equal(catalog.metadata.get('gamma').label, 'gamma');
  assert.equal(catalog.metadata.has('ghost'), false);
  assert.equal(catalog.metadata.get(CONVERSATION), undefined);
});

test('start/stop are leak-free: every subscription is disposed and stop is idempotent', () => {
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: createStorage(), graceMs: 1000 });
  runtime.start();
  assert.deepEqual(fake.listenerCounts(), [1, 1, 1, 1]);
  runtime.stop();
  runtime.stop();
  assert.deepEqual(fake.listenerCounts(), [0, 0, 0, 0]);
});


test('0.2 — reorderTab persists the new order without changing the active selection', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitLayout('alpha');
  fake.emitLayout('beta');
  fake.emitLayout('gamma');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'beta', 'gamma']);
  assert.equal(runtime.getSnapshot().active, 'gamma');

  assert.equal(runtime.reorderTab('gamma', 'alpha', false), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'gamma', 'alpha', 'beta']);
  assert.equal(runtime.getSnapshot().active, 'gamma');
  assert.deepEqual(JSON.parse(storage.read(STORAGE_KEY)).tabs, [CONVERSATION, 'gamma', 'alpha', 'beta']);
  assert.equal(runtime.reorderTab('gamma', 'gamma', false), false);
  assert.equal(runtime.reorderTab(CONVERSATION, 'beta', true), false);
  runtime.stop();
});

test('0.2 — closeOtherTabs records history and reopenClosedTab restores in reverse order', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitLayout('alpha');
  fake.emitLayout('beta');
  fake.emitLayout('gamma');
  assert.equal(runtime.hasClosedTab(), false);

  assert.equal(runtime.closeOtherTabs('alpha'), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha']);
  assert.equal(runtime.getSnapshot().active, 'alpha');
  assert.equal(runtime.hasClosedTab(), true);
  assert.equal(fake.selectCalls[fake.selectCalls.length - 1], 'alpha');

  assert.equal(runtime.reopenClosedTab(), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'gamma']);
  assert.equal(runtime.getSnapshot().active, 'gamma');
  assert.equal(runtime.reopenClosedTab(), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'gamma', 'beta']);
  assert.equal(runtime.getSnapshot().active, 'beta');
  assert.equal(runtime.hasClosedTab(), false);
  assert.equal(runtime.reopenClosedTab(), false);
  runtime.stop();
});

test('0.2 — closeRightTabs closes the suffix and reopens the most recent closed tab', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitLayout('alpha');
  fake.emitLayout('beta');
  fake.emitLayout('gamma');

  assert.equal(runtime.closeRightTabs('alpha'), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha']);
  assert.equal(runtime.getSnapshot().active, 'alpha');
  assert.equal(runtime.hasClosedTab(), true);

  assert.equal(runtime.reopenClosedTab(), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha', 'gamma']);
  assert.equal(runtime.getSnapshot().active, 'gamma');
  assert.equal(runtime.hasClosedTab(), true);
  runtime.stop();
});

test('0.2 — closeTab keeps a closed history entry and can be reopened', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitLayout('alpha');
  fake.emitLayout('beta');
  runtime.closeTab('alpha');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'beta']);
  assert.equal(runtime.hasClosedTab(), true);
  assert.equal(runtime.reopenClosedTab(), true);
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'beta', 'alpha']);
  assert.equal(runtime.getSnapshot().active, 'alpha');
  runtime.stop();
});

test('runtime keeps MAX_TABS, evicts the oldest panel, and persists the same active tab', () => {
  const storage = createStorage();
  const ids = Array.from({ length: 45 }, function (_, i) { return 'p' + i; });
  const fake = createFakeContext({ main: ids });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  for (const id of ids) fake.emitLayout(id);
  const snapshot = runtime.getSnapshot();
  assert.equal(snapshot.tabs.length, 40);
  assert.equal(snapshot.tabs[0], CONVERSATION);
  assert.equal(snapshot.tabs.includes('p0'), false);
  assert.equal(snapshot.tabs[snapshot.tabs.length - 1], 'p44');
  assert.equal(snapshot.active, 'p44');
  const saved = JSON.parse(storage.read(STORAGE_KEY));
  assert.deepEqual(saved.tabs, snapshot.tabs);
  assert.equal(saved.active, 'p44');
  assert.deepEqual(snapshot.tabs.slice(1, 4), ['p6', 'p7', 'p8']);
  runtime.stop();
});

test('manually opening a closed panel clears its history entry and cannot flood the 25-slot stack', () => {
  const storage = createStorage();
  const fake = createFakeContext();
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  fake.emitLayout('alpha');
  fake.emitLayout('beta');
  fake.emitLayout('gamma');
  runtime.closeTab('gamma');
  assert.equal(runtime.hasClosedTab(), true);
  fake.emitLayout('gamma');
  assert.equal(runtime.hasClosedTab(), false, 'sidebar reopening consumes the closed entry');
  for (let i = 0; i < 30; i += 1) {
    runtime.closeTab('gamma');
    fake.emitLayout('gamma');
  }
  runtime.closeTab('alpha');
  assert.equal(runtime.hasClosedTab(), true);
  assert.equal(runtime.reopenClosedTab(), true);
  assert.equal(runtime.getSnapshot().tabs.includes('alpha'), true);
  assert.equal(runtime.hasClosedTab(), false, 'stale gamma entries must not remain');
  runtime.stop();
});

test('reopening a closed panel at the tab limit evicts the oldest panel and keeps selection valid', () => {
  const storage = createStorage();
  const ids = Array.from({ length: 40 }, function (_, i) { return 'limit-' + i; });
  const fake = createFakeContext({ main: ids.concat(['extra']) });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  runtime.start();
  for (const id of ids) fake.emitLayout(id);
  fake.emitLayout('extra');
  assert.equal(runtime.getSnapshot().tabs.length, 40);
  assert.equal(runtime.getSnapshot().active, 'extra');
  runtime.closeTab('extra');
  assert.equal(runtime.hasClosedTab(), true);
  assert.equal(runtime.reopenClosedTab(), true);
  assert.equal(runtime.getSnapshot().tabs.length, 40);
  assert.equal(runtime.getSnapshot().tabs.includes('extra'), true);
  assert.equal(runtime.getSnapshot().active, 'extra');
  runtime.stop();
});

test('running indicator follows the current session lifecycle and ignores completion-only states', () => {
  const fake = createActivityContext({ mainRunning: true });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: createStorage(), graceMs: 1000 });
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'initial running snapshot is reflected before start');
  assert.equal(runtime.isTabRunning('alpha'), false, 'only Chat reports session activity');
  runtime.start();
  fake.setSummary('main', { running: false });
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'explicit status true wins over summary false');
  const initialRevision = runtime.getSnapshot().revision;
  fake.setStatus('main', false, { pendingInteraction: { kind: 'approval' }, completionUnread: true, completionFailed: true });
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'completed/failed/unread or awaiting state without running hides the spinner');
  assert.equal(runtime.getSnapshot().revision > initialRevision, true);
  const stoppedRevision = runtime.getSnapshot().revision;
  fake.setStatus('main', true, { completionUnread: true, completionFailed: true });
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'running wins regardless of previous unread/error flags');
  assert.equal(runtime.getSnapshot().revision > stoppedRevision, true);
  fake.setStatus('main', false);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'completion/stop hides immediately');
  fake.setStatus('main', undefined);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'unknown status does not spin');
  fake.setSummary('main', { running: true });
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'summary flag is fallback while status is unknown');
  fake.setStatus('main', false);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'explicit status false overrides stale summary true');
  runtime.stop();
  assert.deepEqual(fake.activityListenerCounts(), [0, 0]);
  const afterStop = runtime.getSnapshot().revision;
  fake.setStatus('main', true);
  assert.equal(runtime.isTabRunning(CONVERSATION), false);
  assert.equal(runtime.getSnapshot().revision, afterStop, 'detached status updates do not emit');
});

test('only the current main-view session drives the Chat indicator, not other running sessions', () => {
  const fake = createActivityContext({
    sessionList: {
      ids: ['alpha', 'beta'],
      byId: {
        alpha: { id: 'alpha', running: false, retainedBy: { mainView: 1 } },
        beta: { id: 'beta', running: true, retainedBy: {} }
      },
      projectionsBySession: {}
    },
    sessionStatuses: new Map([['alpha', activityRecord(false)], ['beta', activityRecord(true)]])
  });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: createStorage(), graceMs: 1000 });
  runtime.start();
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'background beta is not what Chat shows');
  fake.setMainView('beta');
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'selecting the running session starts the indicator');
  fake.setStatus('alpha', true);
  assert.equal(runtime.isTabRunning(CONVERSATION), true);
  fake.setMainView('alpha');
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'new current session is running');
  fake.setStatus('beta', false);
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'background session status does not alter current indicator');
  fake.setStatus('alpha', false);
  assert.equal(runtime.isTabRunning(CONVERSATION), false);
  runtime.stop();
});

test('a running direct subagent keeps the indicator visible while the parent session is idle', () => {
  const fake = createActivityContext({
    sessionList: {
      ids: ['main'],
      byId: {
        main: { id: 'main', running: false, retainedBy: { mainView: 1 } },
        child: { id: 'child', running: true, retainedBy: {} }
      },
      projectionsBySession: {}
    },
    sessionStatuses: new Map([['main', activityRecord(false)], ['child', activityRecord(true)]])
  });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: createStorage(), graceMs: 1000 });
  runtime.start();
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'unrelated running child is ignored before it belongs to the current session');
  fake.setCatalog('main', ['child']);
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'direct subagent of current main session counts as in progress');
  fake.setStatus('child', false);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'explicit child stop hides even if summary is stale');
  fake.deleteStatus('child');
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'child summary running is fallback when status is unknown');
  fake.setSummary('child', { running: false });
  assert.equal(runtime.isTabRunning(CONVERSATION), false);
  fake.setCatalog('main', []);
  fake.setStatus('child', true);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'child no longer in current session catalog is ignored');
  runtime.stop();
});

test('running indicator follows reachable subagent descendants, excluding external and cyclic branches', () => {
  const fake = createActivityContext({
    sessionList: {
      ids: ['main'],
      byId: {
        main: { id: 'main', running: false, retainedBy: { mainView: 1 } },
        child: { id: 'child', running: false, retainedBy: {} },
        grandchild: { id: 'grandchild', running: true, retainedBy: {} },
        external: { id: 'external', running: true, retainedBy: {} }
      },
      projectionsBySession: {}
    },
    sessionStatuses: new Map([
      ['main', activityRecord(false)],
      ['child', activityRecord(false)],
      ['grandchild', activityRecord(true)],
      ['external', activityRecord(true)]
    ])
  });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: createStorage(), graceMs: 1000 });
  runtime.start();
  fake.setCatalog('main', ['child']);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'idle parent and directly linked child are not running');
  fake.setCatalog('child', ['grandchild']);
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'running grandchild of current session counts');
  fake.setStatus('grandchild', false);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'all descendants stopped hides the indicator');
  fake.setStatus('child', true);
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'intermediate child running also counts');
  fake.setStatus('child', false);
  fake.setStatus('grandchild', true);
  fake.setCatalog('main', [{ id: 'external', mode: 'external' }, { id: 'child' }]);
  assert.equal(runtime.isTabRunning(CONVERSATION), true, 'mixed catalog still reaches the internal running descendant');
  fake.setCatalog('main', [{ id: 'external', mode: 'external' }]);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'external entries are static aliases and are ignored even when a summary reports running');
  fake.setStatus('external', false);
  fake.setStatus('grandchild', false);
  fake.setCatalog('main', ['child']);
  fake.setCatalog('child', ['grandchild', 'main']);
  fake.setCatalog('grandchild', ['child']);
  assert.equal(runtime.isTabRunning(CONVERSATION), false, 'cyclic idle catalogs terminate with hidden indicator');
  runtime.stop();
});

/** Add DSH 0.3.0-rc.4-shaped native guides, body entries and terminal/browser controllers to a controller fake. */
function addNativeServices(base, options = {}) {
  const ctx = base.ctx;
  let kinds = new Set(options.kinds ?? ['terminal', 'browser']);
  let guides = options.guides ?? {};
  const registryListeners = new Set();
  const catalogListeners = new Set();
  let catalog = options.shortcuts ?? [
    { id: 'terminal.new', keys: ['⌃', String.fromCharCode(96)], aria: 'Control+Backquote' },
    { id: 'browser.new', keys: ['⌘', 'T'], aria: 'Meta+T' }
  ];
  let shellResult = options.shellResult ?? {
    shells: [{ name: 'zsh', path: '/bin/zsh' }, { name: 'bash', path: '/bin/bash' }],
    selectedShell: '/bin/zsh'
  };
  const registry = {
    get(kind) {
      if (!kinds.has(kind)) return undefined;
      return { kind, guide: guides[kind] ?? [{ id: 'new' }] };
    },
    subscribe(listener) { registryListeners.add(listener); return function () { registryListeners.delete(listener); }; }
  };
  const catalogSource = {
    getSnapshot() { return catalog; },
    subscribe(listener) { catalogListeners.add(listener); return function () { catalogListeners.delete(listener); }; }
  };
  const shellCalls = [];
  const terminalViews = [];
  const terminalCloses = [];
  const retainCalls = [];
  const browserMounts = [];
  const browserInjectCalls = [];
  let nextTerminalId = 0;
  const webTerminals = {
    launchShells(sessionId, signal) { shellCalls.push({ method: 'launchShells', sessionId, signal }); return Promise.resolve(shellResult); },
    selectShell(path) { shellCalls.push({ method: 'selectShell', path }); },
    view(sessionId, key, contentId, terminalId, shellPath) {
      const view = {
        id: 'host-terminal-' + (++nextTerminalId),
        state: { getSnapshot() { return { phase: 'idle', writable: false }; }, subscribe() { return function () {}; } },
        mount() { return function () {}; }, connect() {}, refresh() { return Promise.resolve(); }
      };
      terminalViews.push({ sessionId, key, contentId, terminalId, shellPath, view });
      return view;
    },
    close(sessionId, key, contentId, terminalId) { terminalCloses.push({ sessionId, key, contentId, terminalId }); },
    retainTabs(tabs) { retainCalls.push(Array.isArray(tabs) ? tabs.map(function (tab) { return { sessionId: tab.sessionId, tabId: tab.tabId, contentId: tab.contentId }; }) : tabs); }
  };
  const browserInjected = {
    keyedHooks: { browserState() { return undefined; } },
    mount(request) { browserMounts.push(request); return function () {}; },
    loadUrl() {}, restore() {}, goBack() {}, goForward() {}, reload() {}, setSandbox() {}, dispose() { return Promise.resolve(); }, rebind() {}
  };
  const terminalEntry = {
    options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal' },
    component: function FakeTerminalBody() { return null; }, locale: 'sidebarTerminal'
  };
  const browserEntry = {
    options: { key: '@deepseek-ai/dsh-client-ui-sidebar-browser' },
    component: function FakeBrowserBody() { return null; }, locale: 'sidebarBrowser', store: {},
    inject(sessionId, actions) { browserInjectCalls.push({ sessionId, actions }); return browserInjected; }
  };
  const originalEntriesOfSlot = ctx.slots.entriesOfSlot;
  ctx.slots.entriesOfSlot = function (key) {
    if (key === 'sidebar.right.pane.tab') return [terminalEntry, browserEntry];
    return originalEntriesOfSlot.call(ctx.slots, key);
  };
  const sidebarRight = {
    mounted: { getSnapshot() { return 'main'; } },
    openTabs: { getSnapshot() { return options.openTabs ?? []; } },
    // Present in DSH's service even though the corrected integration never calls these to open a terminal/browser.
    openTabFromTarget() { throw new Error('right-sidebar open should not be called'); },
    openTabIn() { throw new Error('right-sidebar open should not be called'); },
    openTab() { throw new Error('right-sidebar open should not be called'); }
  };
  ctx.sidebarRight = sidebarRight;
  ctx.sidebarRightTabs = registry;
  ctx.shortcuts = { catalog: catalogSource };
  ctx.webTerminals = webTerminals;
  const previousGet = ctx.get;
  ctx.get = function (name, strict) {
    if (name === 'sidebarRight') return sidebarRight;
    if (name === 'sidebarRightTabs') return registry;
    if (name === 'shortcuts') return ctx.shortcuts;
    if (name === 'webTerminals') return webTerminals;
    return previousGet ? previousGet.call(ctx, name, strict) : undefined;
  };
  return {
    ...base, shellCalls, terminalViews, terminalCloses, retainCalls, browserMounts, browserInjectCalls,
    get registeredMain() { return base.registeredMain; },
    setKinds(next) { kinds = new Set(next); for (const listener of Array.from(registryListeners)) listener(); },
    setGuides(next) { guides = next; for (const listener of Array.from(registryListeners)) listener(); },
    setShortcuts(next) { catalog = next; for (const listener of Array.from(catalogListeners)) listener(); },
    nativeListenerCounts() { return [registryListeners.size, catalogListeners.size]; }
  };
}

test('native + actions follow available DSH sidebar guides and effective shortcut labels', () => {
  const native = addNativeServices(createActivityContext());
  const runtime = createTabWorkspaceRuntime(native.ctx, { storage: createStorage(), graceMs: 1000 });
  assert.deepEqual(runtime.getSnapshot().nativeActions.map(function (action) { return [action.kind, action.keys, action.aria, action.hasShellMenu]; }), [
    ['terminal', ['⌃', String.fromCharCode(96)], 'Control+Backquote', true],
    ['browser', ['⌘', 'T'], 'Meta+T', false]
  ]);
  runtime.start();
  const before = runtime.getSnapshot().revision;
  native.setKinds(['terminal']);
  assert.equal(runtime.getSnapshot().revision, before + 1, 'guide registration change rerenders subscribers');
  assert.deepEqual(runtime.getSnapshot().nativeActions.map(function (action) { return action.kind; }), ['terminal']);
  native.setShortcuts([{ id: 'terminal.new', keys: ['Ctrl', '+', String.fromCharCode(96)], aria: 'Control+Backquote' }]);
  assert.deepEqual(runtime.getSnapshot().nativeActions[0].keys, ['Ctrl', '+', String.fromCharCode(96)], 'effective shortcut changes are reflected');
  native.setKinds(['terminal', 'browser']);
  native.setGuides({ browser: [] });
  assert.deepEqual(runtime.getSnapshot().nativeActions.map(function (action) { return action.kind; }), ['terminal'], 'a kind without the guide new entry is not exposed');
  runtime.stop();
  assert.deepEqual(native.nativeListenerCounts(), [0, 0], 'native subscriptions detach on stop');
});

test('openNativeAction creates central terminal/browser main tabs, closes them cleanly and never persists them', () => {
  const native = addNativeServices(createActivityContext());
  const storage = createStorage();
  const runtime = createTabWorkspaceRuntime(native.ctx, { storage, graceMs: 1000 });
  runtime.start();

  assert.equal(runtime.openNativeAction('browser'), true);
  let snap = runtime.getSnapshot();
  const browserId = snap.tabs[1];
  assert.equal(snap.tabs.length, 2, 'new browser is a main-strip tab alongside Chat');
  assert.equal(nativeTabKind(browserId), 'browser');
  assert.equal(snap.active, browserId, 'new browser becomes the active central panel');
  assert.equal(native.registeredMain.length, 1, 'a dynamic DSH main panel is registered');
  assert.equal(native.registeredMain[0].options.key, browserId);
  assert.equal(typeof native.registeredMain[0].component, 'function');
  assert.equal(native.browserInjectCalls.length, 1);
  assert.equal(native.browserInjectCalls[0].sessionId, 'main');
  assert.equal(typeof native.browserInjectCalls[0].actions.replace, 'function', 'browser receives the native store-bound actions');
  assert.deepEqual(JSON.parse(storage.read(STORAGE_KEY)), { tabs: [CONVERSATION], active: CONVERSATION }, 'native tabs are not persisted');
  assert.equal(runtime.hasClosedTab(), false, 'native tabs do not enter reopen history');
  assert.equal(runtime.getCatalog().panelMetadata.some(function (item) { return item.id === browserId; }), false, 'native tabs are not duplicated in the picker panel list');

  assert.equal(runtime.openNativeAction('terminal', { shellPath: '/bin/bash' }), true);
  snap = runtime.getSnapshot();
  const bashId = snap.tabs[2];
  assert.equal(snap.tabs.length, 3);
  assert.equal(nativeTabKind(bashId), 'terminal');
  assert.equal(snap.active, bashId);
  assert.deepEqual(native.shellCalls[0], { method: 'selectShell', path: '/bin/bash' });
  assert.equal(native.terminalViews.length, 1);
  assert.equal(native.terminalViews[0].sessionId, 'main');
  assert.equal(native.terminalViews[0].key, bashId);
  assert.equal(native.terminalViews[0].contentId, bashId);
  assert.equal(native.terminalViews[0].shellPath, '/bin/bash', 'the Shell submenu choice is passed to DSH terminal creation');
  assert.equal(native.retainCalls[native.retainCalls.length - 1].some(function (tab) { return tab.tabId === bashId; }), true, 'the main terminal is retained alongside any sidebar terminal tabs');
  assert.equal(native.registeredMain.length, 2);

  native.ctx.layout.selectPanel('alpha');
  snap = runtime.getSnapshot();
  assert.equal(snap.active, 'alpha');
  assert.deepEqual(snap.tabs, [CONVERSATION, browserId, bashId, 'alpha'], 'existing global panels append without discarding native tabs or returning to Chat');

  assert.equal(runtime.openNativeAction('terminal'), true);
  snap = runtime.getSnapshot();
  const zshId = snap.tabs[snap.tabs.length - 1];
  assert.equal(native.terminalViews.length, 2);
  assert.equal(native.terminalViews[1].shellPath, undefined, 'plain New terminal defers to DSH shell preference');
  assert.equal(snap.active, zshId);

  runtime.closeTab(zshId);
  snap = runtime.getSnapshot();
  assert.deepEqual(snap.tabs, [CONVERSATION, browserId, bashId, 'alpha'], 'closing removes only that native tab');
  assert.equal(snap.active, 'alpha', 'closing active native tab selects the left neighbour');
  assert.equal(native.terminalCloses.length, 1);
  assert.equal(native.terminalCloses[0].key, zshId);
  assert.equal(native.registeredMain.some(function (entry) { return entry.options.key === zshId; }), false, 'closing disposes its main-slot registration');
  assert.equal(native.browserMounts.length, 0, 'controller tests do not render bodies; live/jsdom coverage handles mounting');
  assert.equal(runtime.hasClosedTab(), false, 'closing a native tab does not pollute ordinary reopen history');

  runtime.closeTab(bashId);
  assert.equal(native.terminalCloses.length, 2);
  assert.equal(runtime.getSnapshot().active, 'alpha', 'closing inactive native terminal does not alter active global panel');
  runtime.stop();
  assert.equal(native.registeredMain.some(function (entry) { return nativeTabKind(entry.options.key) !== null; }), false, 'stop unregisters remaining native main panels');
  assert.deepEqual(JSON.parse(storage.read(STORAGE_KEY)), { tabs: [CONVERSATION, 'alpha'], active: 'alpha' }, 'only the persistent tabs are restored after closing native tabs');
});

test('native tabs are ignored on reload and unavailable kinds still fail closed', () => {
  const resumed = addNativeServices(createActivityContext({ main: ['alpha'] }));
  const storage = createStorage({ [STORAGE_KEY]: JSON.stringify({ tabs: [CONVERSATION, 'alpha', 'tabw:terminal:99'], active: 'tabw:terminal:99' }) });
  const runtime = createTabWorkspaceRuntime(resumed.ctx, { storage, graceMs: 1000 });
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha'], 'native runtime occurrences are never rehydrated from storage');
  resumed.setKinds(['terminal']);
  runtime.start();
  assert.equal(runtime.openNativeAction('browser'), false, 'a kind without a DSH guide cannot create a tab');
  assert.deepEqual(runtime.getSnapshot().tabs, [CONVERSATION, 'alpha']);
  assert.equal(resumed.registeredMain.length, 0);
  runtime.stop();
});

test('loadNativeShells forwards the active session and abort signal to DSH', async () => {
  const native = addNativeServices(createActivityContext());
  const runtime = createTabWorkspaceRuntime(native.ctx, { storage: createStorage(), graceMs: 1000 });
  runtime.start();
  const controller = new AbortController();
  const result = await runtime.loadNativeShells(controller.signal);
  assert.deepEqual(result, {
    shells: [{ name: 'zsh', path: '/bin/zsh' }, { name: 'bash', path: '/bin/bash' }], selectedShell: '/bin/zsh'
  });
  assert.equal(native.shellCalls[0].method, 'launchShells');
  assert.equal(native.shellCalls[0].sessionId, 'main');
  assert.equal(native.shellCalls[0].signal, controller.signal);
  runtime.stop();
});