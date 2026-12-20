import test from 'node:test';
import assert from 'node:assert/strict';
import { createTabWorkspaceRuntime } from '../src/controller.js';
import { CONVERSATION, STORAGE_KEY } from '../src/state.js';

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
        if (key === 'main') return mainEntries;
        if (key === 'sidebar.panellist') return sidebarEntries;
        return [];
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

test('restores the saved active panel only after its main slot is registered', () => {
  const storage = createStorage({
    [STORAGE_KEY]: JSON.stringify({ tabs: ['alpha', 'beta'], active: 'beta' })
  });
  const fake = createFakeContext({ main: ['alpha'] });
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage, graceMs: 1000 });
  assert.deepEqual(runtime.getSnapshot(), {
    tabs: [CONVERSATION, 'alpha', 'beta'], active: CONVERSATION, revision: 0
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
