import test from 'node:test';
import assert from 'node:assert/strict';
import { createTabWorkspaceRuntime } from '../src/controller.js';
import { BASE_TAB, LEGACY_STORAGE_KEY, MAX_CHILDREN, STORAGE_KEY, conversationKey, panelKey } from '../src/state.js';

function createStorage(initial) {
  const data = new Map(Object.entries(initial ?? {}));
  return { getItem(key) { return data.has(key) ? data.get(key) : null; }, setItem(key, value) { data.set(key, String(value)); }, removeItem(key) { data.delete(key); }, read(key) { return data.get(key) ?? null; } };
}

function makeObservable(initial) {
  let value = initial; const listeners = new Set();
  return { getSnapshot() { return value; }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, set(next) { value = next; for (const fn of Array.from(listeners)) fn(); }, emit() { for (const fn of Array.from(listeners)) fn(); }, get listenerCount() { return listeners.size; }, peek() { return value; } };
}

function activityRecord(running) { return { running, pendingInteraction: undefined, completionUnread: false, completionFailed: false }; }

function createFakeContext(options = {}) {
  const initialSession = options.session === undefined ? 's1' : options.session;
  const initialPanel = options.active === undefined ? null : options.active;
  let activePanelId = initialPanel; let currentSession = initialSession;
  const mainEntries = (options.main ?? ['plugins', 'github', 'alpha', 'beta']).map((key) => ({ options: { key } }));
  const sidebarSpecs = options.sidebar ?? [
    { id: 'plugins', label: '插件', order: 0 }, { id: 'github', label: 'GitHub', order: 1 },
    { id: 'alpha', label: 'Alpha', order: 2 }, { id: 'beta', label: 'Beta', order: 3 }
  ];
  let sidebarEntries = sidebarSpecs.map((item) => ({ options: { id: item.id, label: typeof item.label === 'function' ? item.label : () => item.label, order: item.order ?? 0 }, component: options.iconFor ? options.iconFor(item.id) : null }));
  let dynamicMain = [];
  let sessionList = options.sessionList ?? { ids: ['s1', 's2'], byId: { s1: { id: 's1', displayTitle: 'Session One', retainedBy: { mainView: 1 }, running: false }, s2: { id: 's2', displayTitle: 'Session Two', retainedBy: { mainView: 0 }, running: false } }, projectionsBySession: {} };
  let statuses = new Map(options.statuses ?? [['s1', activityRecord(false)], ['s2', activityRecord(false)]]);
  let shortcuts = options.shortcuts ?? [{ id: 'terminal.new', keys: ['⌃`'], aria: 'Control+Backquote' }, { id: 'browser.new', keys: ['⌘B'], aria: 'Meta+B' }];
  let guides = options.guides ?? { terminal: true, browser: true };
  let openSidebarTabs = [];
  const layoutObs = makeObservable({ activePanelId });
  const adapterCurrent = makeObservable({ key: currentSession });
  const sessionsList = makeObservable(sessionList);
  const statusObs = makeObservable(statuses);
  const shortcutsCatalog = makeObservable(shortcuts);
  const openTabsObs = makeObservable(openSidebarTabs);
  const sidebarTypesObs = makeObservable({});
  const localeObs = makeObservable({ revision: 0 });
  const mainListeners = new Set(); const sidebarListeners = new Set(); const slotEntries = options.slotEntries ?? {};
  const selectCalls = []; const openSessionCalls = []; const openRightCalls = [];
  const terminals = { created: [], closed: [], retainCalls: [], selectedShell: undefined, shells: options.shells ?? [{ name: 'zsh', path: '/bin/zsh' }, { name: 'bash', path: '/bin/bash' }], selected: '/bin/zsh',
    view(sessionId, key, contentId, terminalId, shellPath) { const view = { id: 'host-term-' + (this.created.length + 1), state: makeObservable({ status: 'running' }), close: async () => {} }; this.created.push({ sessionId, key, contentId, terminalId, shellPath, view }); return view; },
    close(...args) { this.closed.push(args); }, retainTabs(tabs) { this.retainCalls.push(tabs.map(t => ({ ...t }))); },
    async launchShells(sessionId, signal) { if (this.failShells) throw new Error('shells unavailable'); return { shells: this.shells.slice(), selectedShell: this.selected }; },
    selectShell(path) { this.selectedShell = path; this.selected = path; } };
  const terminalBody = options.terminalBody ?? function TerminalBody() { return null; };
  const browserBody = options.browserBody ?? function BrowserBody() { return null; };
  const browserEntry = { options: { key: '@deepseek-ai/dsh-client-ui-sidebar-browser', locale: 'sidebarBrowser' }, module: '@deepseek-ai/dsh-client-ui-sidebar-browser', component: browserBody, inject(sessionId, actions) { return { mount() {}, loadUrl() {}, restore() {}, goBack() {}, goForward() {}, reload() {}, setSandbox() {}, keyedHooks: {} }; } };
  const terminalEntry = { options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal', locale: 'sidebarTerminal' }, module: '@deepseek-ai/dsh-client-ui-sidebar-terminal', component: terminalBody };
  const sidebarRight = { mounted: { getSnapshot: () => currentSession }, openTabs: openTabsObs, openTabIn() { openRightCalls.push('openTabIn'); }, openTab() { openRightCalls.push('openTab'); }, openTabFromTarget() { openRightCalls.push('openTabFromTarget'); } };
  const sidebarRightTabs = { get(kind) { return guides[kind] ? { guide: [{ id: 'new' }] } : undefined; }, subscribe: sidebarTypesObs.subscribe };
  const ctx = {
    get(name) { switch (name) { case 'sessions': return { list: sessionsList }; case 'uiSession:sessionStatus': return statusObs; case 'sidebarRight': return sidebarRight; case 'sidebarRightTabs': return sidebarRightTabs; case 'shortcuts': return { catalog: shortcutsCatalog }; case 'webTerminals': return terminals; case 'uiWorkspace': return { openSession(target) { openSessionCalls.push(target); openSessionCalls.push(target); currentSession = target; adapterCurrent.set({ key: target }); activePanelId = null; layoutObs.set({ activePanelId: null }); } }; default: return undefined; } },
    layout: { panelInfo: layoutObs, selectPanel(id) { if (id !== null && !mainEntries.some(e => e.options.key === id) && !dynamicMain.some(e => e.options.key === id)) throw new Error('unknown main panel ' + id); selectCalls.push(id); activePanelId = id; layoutObs.set({ activePanelId }); } },
    slots: { entriesOfSlot(key) { if (key === 'main') return mainEntries.concat(dynamicMain); if (key === 'sidebar.panellist') return sidebarEntries; if (key === 'sidebar.right.pane.tab') return [terminalEntry, browserEntry]; return slotEntries[key] ?? []; }, register(options, component) { if (!options || options.name !== 'main' || typeof options.key !== 'string') return function () {}; const entry = { options, component }; dynamicMain.push(entry); emitMain(); let live = true; return function () { if (!live) return; live = false; dynamicMain = dynamicMain.filter(item => item !== entry); emitMain(); }; }, subscribe(key, fn) { if (key === 'main') { mainListeners.add(fn); return () => mainListeners.delete(fn); } if (key === 'sidebar.panellist') { sidebarListeners.add(fn); return () => sidebarListeners.delete(fn); } return () => {}; } },
    locale: { subscribe: localeObs.subscribe },
    uiSession: { adapter: { current: adapterCurrent }, sessionStatus: statusObs },
  };
  function emitMain() { for (const fn of Array.from(mainListeners)) fn(); }
  return { ctx, layoutObs, adapterCurrent, sessionsList, statusObs, shortcutsCatalog, openTabsObs, sidebarTypesObs, localeObs, terminals, sidebarRight, sidebarRightTabs, selectCalls, openSessionCalls, openRightCalls, get activePanelId() { return layoutObs.peek().activePanelId; }, get currentSession() { return adapterCurrent.peek().key; }, get dynamicMain() { return dynamicMain; }, get guides() { return guides; }, set guides(value) { guides = value; }, get shortcuts() { return shortcutsCatalog.peek(); }, set shortcuts(value) { shortcuts = value; shortcutsCatalog.set(value); }, get sidebar() { return sidebarEntries; }, setSidebar(specs) { sidebarEntries = specs.map(item => ({ options: { id: item.id, label: () => item.label, order: item.order ?? 0 }, component: item.icon ?? null })); for (const fn of Array.from(sidebarListeners)) fn(); }, removeMain(key) { const i = mainEntries.findIndex(e => e.options.key === key); if (i !== -1) mainEntries.splice(i, 1); emitMain(); }, emitMain, setMainViews(ids) { sessionList = { ...sessionList, byId: Object.fromEntries(Object.entries(sessionList.byId).map(([id, row]) => [id, { ...row, retainedBy: { mainView: ids.includes(id) ? 1 : 0 } }])) }; sessionsList.set(sessionList); }, setTitle(sessionId, title) { sessionList = { ...sessionList, byId: { ...sessionList.byId, [sessionId]: { ...sessionList.byId[sessionId], displayTitle: title } } }; sessionsList.set(sessionList); }, setRunning(id, running) { statuses = new Map(statuses); statuses.set(id, activityRecord(running)); statusObs.set(statuses); }, setProjection(id, catalog) { sessionList = { ...sessionList, projectionsBySession: { ...sessionList.projectionsBySession, [id]: { values: { subagentCatalog: catalog } } } }; sessionsList.set(sessionList); }, setOpenTabs(tabs) { openTabsObs.set(tabs); }, listenerCounts() { return { layout: layoutObs.listenerCount, session: adapterCurrent.listenerCount, main: mainListeners.size, sidebar: sidebarListeners.size, sessions: sessionsList.listenerCount, status: statusObs.listenerCount, shortcuts: shortcutsCatalog.listenerCount, locale: localeObs.listenerCount, openTabs: openTabsObs.listenerCount }; } };
}

function createRuntime(fake, options = {}) {
  const runtime = createTabWorkspaceRuntime(fake.ctx, { storage: options.storage ?? createStorage(), graceMs: options.graceMs ?? -1, document: options.document === undefined ? null : options.document });
  runtime.start();
  return runtime;
}

test('startup stays on the current conversation root with no overlay or cross-context tabs', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  const s = rt.getSnapshot();
  assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.overlayVisible, false); assert.equal(s.active, BASE_TAB);
  assert.equal(s.children.length, 0); assert.equal(s.rootLabel, 'Session One'); assert.deepEqual(fake.selectCalls, []);
  assert.equal(rt.isTabRunning(BASE_TAB), false); rt.stop(); rt.stop();
});

test('left navigation swaps the entire visible layout between a panel context and the conversation root', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  assert.equal(rt.leftNav(panelKey('plugins')), true);
  let s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:plugins'); assert.equal(s.contextKind, 'panel'); assert.equal(s.contextId, 'plugins');
  assert.equal(s.overlayVisible, true); assert.equal(s.active, BASE_TAB); assert.equal(s.children.length, 0); assert.equal(s.rootLabel, '插件');
  assert.equal(fake.activePanelId, 'plugins');
  rt.leftNav(conversationKey('s1'));
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.overlayVisible, false); assert.equal(fake.activePanelId, null);
  assert.deepEqual(fake.openRightCalls, []); rt.stop();
});

test('a + panel child belongs to its context; left menu GitHub opens GitHub own context and switching back restores the child', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins');
  assert.equal(rt.openPanelChild('plugins'), false);
  assert.equal(rt.openPanelChild('github'), true);
  let s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:plugins'); assert.equal(s.active, 'panel:github');
  assert.deepEqual(s.children.map(c => c.panelId), ['github']); assert.equal(fake.activePanelId, 'github');
  rt.leftNav('panel:github');
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:github'); assert.equal(s.active, BASE_TAB); assert.equal(s.children.length, 0); assert.equal(fake.activePanelId, 'github');
  rt.leftNav('panel:plugins');
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:plugins'); assert.equal(s.active, 'panel:github'); assert.equal(s.children.length, 1); assert.equal(fake.activePanelId, 'github');
  rt.leftNav('panel:plugins');
  s = rt.getSnapshot(); assert.equal(s.active, BASE_TAB); assert.equal(s.children.length, 1); assert.equal(fake.activePanelId, 'plugins');
  rt.leftNav('panel:plugins');
  s = rt.getSnapshot(); assert.equal(s.active, BASE_TAB); assert.equal(fake.activePanelId, 'plugins');
  rt.stop();
});

test('panel children are deduplicated inside one context and activated when added again', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins'); assert.equal(rt.openPanelChild('alpha'), true); assert.equal(rt.openPanelChild('beta'), true);
  assert.equal(rt.getSnapshot().children.length, 2);
  assert.equal(rt.chooseTab('panel:alpha'), true); assert.equal(rt.getSnapshot().active, 'panel:alpha'); assert.equal(fake.activePanelId, 'alpha');
  assert.equal(rt.openPanelChild('alpha'), true);
  assert.deepEqual(rt.getSnapshot().children.map(c => c.panelId), ['alpha', 'beta']); assert.equal(rt.getSnapshot().active, 'panel:alpha');
  rt.stop();
});

test('conversation contexts are isolated per session and restore their own child and active tab', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  assert.equal(rt.openPanelChild('github'), true);
  let s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.active, 'panel:github'); assert.equal(fake.activePanelId, 'github');
  rt.leftNav('conversation:s2');
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s2'); assert.equal(s.active, BASE_TAB); assert.equal(s.children.length, 0);
  assert.equal(fake.currentSession, 's2'); assert.equal(fake.activePanelId, null);
  assert.equal(rt.openPanelChild('beta'), true);
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s2'); assert.equal(s.active, 'panel:beta'); assert.equal(s.children.length, 1);
  rt.leftNav('conversation:s1');
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.active, 'panel:github'); assert.deepEqual(s.children.map(c => c.panelId), ['github']);
  assert.equal(fake.currentSession, 's1'); assert.equal(fake.activePanelId, 'github');
  rt.stop();
});

test('choosing the base anchor returns to the conversation root; panel base selected within its context', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.openPanelChild('alpha'); rt.chooseTab(BASE_TAB);
  let s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.active, BASE_TAB); assert.equal(s.overlayVisible, false); assert.equal(fake.activePanelId, null);
  assert.equal(rt.chooseTab(BASE_TAB), true); assert.equal(rt.getSnapshot().active, BASE_TAB); assert.deepEqual(rt.getSnapshot().children.map(c => c.panelId), ['alpha']);
  rt.leftNav('panel:plugins'); rt.openPanelChild('beta'); rt.chooseTab(BASE_TAB);
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:plugins'); assert.equal(s.active, BASE_TAB); assert.equal(fake.activePanelId, 'plugins'); assert.deepEqual(s.children.map(c => c.panelId), ['beta']);
  assert.equal(rt.chooseTab('panel:missing'), false);
  rt.stop();
});

test('closing children stays in the current context and follows right, left, then root', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins'); rt.leftNav('conversation:s1'); rt.openPanelChild('beta'); rt.leftNav('panel:plugins');
  for (const id of ['alpha', 'beta', 'github']) assert.equal(rt.openPanelChild(id), true);
  assert.equal(rt.closeTab(BASE_TAB), false); assert.equal(rt.getSnapshot().children.length, 3);
  assert.equal(rt.chooseTab('panel:alpha'), true);
  assert.equal(rt.closeTab('panel:alpha'), true);
  let s = rt.getSnapshot(); assert.equal(s.active, 'panel:beta'); assert.equal(fake.activePanelId, 'beta'); assert.deepEqual(s.children.map(c => c.panelId), ['beta', 'github']);
  assert.equal(rt.closeOtherTabs('panel:beta'), true);
  s = rt.getSnapshot(); assert.equal(s.active, 'panel:beta'); assert.deepEqual(s.children.map(c => c.panelId), ['beta']); assert.equal(fake.activePanelId, 'beta');
  assert.equal(rt.reopenClosedTab(), true);
  s = rt.getSnapshot(); assert.equal(s.active, 'panel:github'); assert.deepEqual(s.children.map(c => c.panelId), ['beta', 'github']);
  assert.equal(rt.closeRightTabs('panel:beta'), true);
  s = rt.getSnapshot(); assert.equal(s.active, 'panel:beta'); assert.deepEqual(s.children.map(c => c.panelId), ['beta']);
  assert.equal(rt.closeTab('panel:beta'), true);
  s = rt.getSnapshot(); assert.equal(s.active, BASE_TAB); assert.equal(s.children.length, 0); assert.equal(fake.activePanelId, 'plugins');
  assert.equal(rt.hasClosedTab(), true); rt.leftNav('conversation:s1');
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.deepEqual(s.children.map(c => c.panelId), ['beta']); assert.equal(rt.hasClosedTab(), false);
  rt.leftNav('panel:plugins'); assert.equal(rt.reopenClosedTab(), true); assert.deepEqual(rt.getSnapshot().children.map(c => c.panelId), ['beta']);
  rt.stop();
});

test('closing an inactive child leaves active and host selection unchanged', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins'); rt.openPanelChild('alpha'); rt.openPanelChild('beta'); rt.chooseTab('panel:alpha');
  const before = fake.selectCalls.length;
  assert.equal(rt.closeTab('panel:beta'), true);
  assert.equal(rt.getSnapshot().active, 'panel:alpha'); assert.equal(fake.activePanelId, 'alpha'); assert.equal(fake.selectCalls.length, before);
  rt.stop();
});

test('reorder stays within children, persists order and leaves active unchanged', () => {
  const storage = createStorage(); const fake = createFakeContext(); const rt = createRuntime(fake, { storage });
  rt.leftNav('panel:plugins'); rt.openPanelChild('alpha'); rt.openPanelChild('beta'); rt.openPanelChild('github'); rt.chooseTab('panel:alpha');
  assert.equal(rt.reorderTab('panel:github', 'panel:beta', false), true);
  assert.deepEqual(rt.getSnapshot().children.map(c => c.panelId), ['alpha', 'github', 'beta']); assert.equal(rt.getSnapshot().active, 'panel:alpha');
  assert.equal(rt.reorderTab('panel:github', BASE_TAB, false), true);
  assert.deepEqual(rt.getSnapshot().children.map(c => c.panelId), ['github', 'alpha', 'beta']);
  assert.equal(rt.reorderTab(BASE_TAB, 'panel:alpha', false), false); assert.equal(rt.reorderTab('panel:github', 'panel:missing', true), false);
  assert.deepEqual(JSON.parse(storage.read(STORAGE_KEY)).contexts['panel:plugins'].tabs.map(t => t.panelId), ['github', 'alpha', 'beta']);
  rt.stop();
});

test('each context persists independently under the new schema and never rewrites the legacy key', () => {
  const legacyText = JSON.stringify({ tabs: ['conversation', 'plugins'], active: 'plugins' });
  const storage = createStorage({ [LEGACY_STORAGE_KEY]: legacyText }); const fake = createFakeContext(); const rt = createRuntime(fake, { storage });
  rt.leftNav('panel:plugins'); rt.openPanelChild('github'); rt.leftNav('conversation:s1'); rt.openPanelChild('beta');
  const saved = JSON.parse(storage.read(STORAGE_KEY));
  assert.equal(saved.schema, 1); assert.equal(saved.lastContext, 'conversation:s1');
  assert.deepEqual(saved.contexts['panel:plugins'], { tabs: [{ id: 'panel:github', kind: 'panel', panelId: 'github' }], active: 'panel:github' });
  assert.deepEqual(saved.contexts['conversation:s1'], { tabs: [{ id: 'panel:beta', kind: 'panel', panelId: 'beta' }], active: 'panel:beta' });
  assert.equal(storage.read(LEGACY_STORAGE_KEY), legacyText); assert.equal(storage.read(STORAGE_KEY).includes('displayTitle'), false);
  rt.stop(); const fake2 = createFakeContext(); const rt2 = createRuntime(fake2, { storage });
  let s = rt2.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.active, 'panel:beta'); assert.equal(fake2.activePanelId, 'beta');
  rt2.leftNav('panel:plugins'); s = rt2.getSnapshot(); assert.equal(s.active, 'panel:github'); assert.equal(fake2.activePanelId, 'github');
  assert.equal(storage.read(LEGACY_STORAGE_KEY), legacyText); rt2.stop();
});

test('legacy global layout is ignored, and corrupted/future state falls back safely without touching legacy data', () => {
  const legacyText = JSON.stringify({ tabs: ['conversation', 'plugins', 'github'], active: 'github' });
  for (const broken of ['not-json', JSON.stringify({ schema: 9, contexts: { 'panel:plugins': {} } }), JSON.stringify({ schema: 1, contexts: [] })]) {
    const storage = createStorage({ [LEGACY_STORAGE_KEY]: legacyText, [STORAGE_KEY]: broken }); const fake = createFakeContext(); const rt = createRuntime(fake, { storage });
    let s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.active, BASE_TAB); assert.equal(s.children.length, 0);
    assert.equal(storage.read(STORAGE_KEY), broken); assert.equal(storage.read(LEGACY_STORAGE_KEY), legacyText);
    rt.leftNav('panel:plugins'); assert.equal(JSON.parse(storage.read(STORAGE_KEY)).schema, 1); assert.equal(storage.read(LEGACY_STORAGE_KEY), legacyText); rt.stop();
  }
  let calls = 0; const badStorage = { getItem() { return '{}'; }, setItem() { calls += 1; throw new Error('quota'); } };
  const fake = createFakeContext(); const rt = createRuntime(fake, { storage: badStorage }); rt.leftNav('panel:plugins'); rt.openPanelChild('github'); assert.equal(rt.getSnapshot().active, 'panel:github'); assert.ok(calls > 0); rt.stop();
});

test('removing a main panel prunes only that child after grace and selects the panel root when active disappeared', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins'); rt.openPanelChild('alpha'); rt.openPanelChild('beta'); assert.equal(fake.activePanelId, 'beta');
  fake.removeMain('beta');
  const s = rt.getSnapshot(); assert.deepEqual(s.children.map(c => c.panelId), ['alpha']); assert.equal(s.active, BASE_TAB); assert.equal(fake.activePanelId, 'plugins');
  rt.leftNav('panel:github'); rt.openPanelChild('alpha'); fake.removeMain('alpha');
  assert.equal(rt.getSnapshot().activeContextKey, 'panel:github'); assert.equal(rt.getSnapshot().active, BASE_TAB); assert.equal(rt.getSnapshot().children.length, 0);
  rt.stop();
});

test('external host navigation switches context, while a host change to a child of the current context activates that child', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  assert.equal(rt.openPanelChild('github'), true); assert.equal(rt.openPanelChild('alpha'), true); rt.chooseTab('panel:github');
  fake.layoutObs.set({ activePanelId: 'alpha' });
  let s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s1'); assert.equal(s.active, 'panel:alpha');
  fake.layoutObs.set({ activePanelId: 'beta' });
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:beta'); assert.equal(s.active, BASE_TAB); assert.equal(fake.activePanelId, 'beta');
  fake.adapterCurrent.set({ key: 's2' }); fake.layoutObs.set({ activePanelId: null });
  s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'conversation:s2'); assert.equal(fake.currentSession, 's2');
  rt.stop();
});

test('native terminal and browser additions become context children, stay alive across switches and are released on close', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins');
  assert.equal(rt.openNativeAction('terminal'), true);
  let s = rt.getSnapshot(); const terminalId = s.children[0].id; assert.match(terminalId, /^tabw:terminal:/); assert.equal(s.children[0].kind, 'terminal'); assert.equal(s.active, terminalId);
  assert.equal(fake.activePanelId, terminalId); assert.equal(fake.dynamicMain.length, 1); assert.equal(fake.terminals.created.length, 1);
  assert.equal(fake.terminals.created[0].sessionId, 's1'); assert.equal(fake.terminals.closed.length, 0); assert.equal(fake.terminals.retainTabs, fake.terminals.retainTabs);
  assert.ok(fake.terminals.retainCalls.some(tabs => tabs.some(tab => tab.tabId === terminalId)));
  const retainRef = fake.terminals.retainTabs;
  assert.equal(rt.openNativeAction('browser'), true);
  s = rt.getSnapshot(); const browserId = s.children[1].id; assert.match(browserId, /^tabw:browser:/); assert.equal(s.active, browserId); assert.equal(fake.activePanelId, browserId);
  rt.leftNav('panel:github'); s = rt.getSnapshot(); assert.equal(s.activeContextKey, 'panel:github'); assert.equal(s.children.length, 0); assert.equal(fake.terminals.closed.length, 0); assert.equal(fake.dynamicMain.length, 2);
  rt.leftNav('panel:plugins'); s = rt.getSnapshot(); assert.equal(s.active, browserId); assert.equal(s.children.length, 2); assert.equal(fake.terminals.closed.length, 0); assert.equal(fake.activePanelId, browserId);
  assert.equal(rt.closeTab(browserId), true);
  assert.equal(rt.getSnapshot().children.some(c => c.id === browserId), false);
  assert.equal(rt.closeTab(terminalId), true);
  s = rt.getSnapshot(); assert.equal(s.children.length, 0); assert.equal(s.active, BASE_TAB); assert.equal(fake.activePanelId, 'plugins');
  assert.equal(fake.terminals.closed.length, 1); assert.equal(fake.dynamicMain.length, 0); assert.equal(fake.terminals.retainTabs, retainRef);
  rt.stop();
});

test('native children are live-only and never enter persistence or the closed/reopen stack', () => {
  const storage = createStorage(); const fake = createFakeContext(); const rt = createRuntime(fake, { storage });
  rt.leftNav('panel:plugins'); rt.openPanelChild('alpha'); rt.openNativeAction('terminal'); rt.openNativeAction('browser');
  const raw = storage.read(STORAGE_KEY); assert.equal(raw.includes('tabw:'), false); assert.equal(JSON.parse(raw).contexts['panel:plugins'].active, 'base');
  const s1 = rt.getSnapshot(); const terminalId = s1.children.find(c => c.kind === 'terminal').id; rt.closeTab(terminalId);
  assert.equal(rt.hasClosedTab(), false); assert.equal(rt.reopenClosedTab(), false);
  assert.equal(rt.chooseTab('panel:alpha'), true);
  rt.stop(); const fake2 = createFakeContext(); const rt2 = createRuntime(fake2, { storage });
  rt2.leftNav('panel:plugins'); const s2 = rt2.getSnapshot(); assert.deepEqual(s2.children.map(c => c.kind), ['panel']); assert.equal(s2.active, 'panel:alpha'); assert.equal(fake2.terminals.created.length, 0);
  rt2.stop();
});

test('native actions respect guides and unavailable services without breaking the bar', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins'); assert.equal(rt.getSnapshot().nativeActions.length, 2);
  fake.guides = { terminal: false, browser: false }; fake.sidebarTypesObs.set({});
  assert.equal(rt.getSnapshot().nativeActions.length, 0); assert.equal(rt.openNativeAction('terminal'), false);
  fake.guides = { terminal: true, browser: true }; fake.sidebarTypesObs.set({}); assert.equal(rt.getSnapshot().nativeActions.length, 2);
  fake.terminals.launchShells = null; fake.sidebarTypesObs.set({}); assert.equal(rt.getSnapshot().nativeActions.some(a => a.kind === 'terminal' && a.hasShellMenu), false); rt.openPanelChild('beta'); assert.equal(rt.getSnapshot().active, 'panel:beta');
  rt.stop();
});

test('capacity is enforced without evicting existing children or closing native content', () => {
  const ids = ['plugins'].concat(Array.from({ length: MAX_CHILDREN + 3 }, (_, i) => 'p' + i));
  const fake = createFakeContext({ main: ids, sidebar: ids.map((id, i) => ({ id, label: id, order: i })) });
  const rt = createRuntime(fake); rt.leftNav('panel:plugins');
  for (let i = 0; i < MAX_CHILDREN; i += 1) assert.equal(rt.openPanelChild('p' + i), true);
  assert.equal(rt.getSnapshot().children.length, MAX_CHILDREN);
  assert.equal(rt.openPanelChild('p' + (MAX_CHILDREN + 1)), false);
  assert.equal(rt.getSnapshot().children.length, MAX_CHILDREN);
  assert.equal(rt.openNativeAction('terminal'), false);
  assert.equal(rt.closeTab('panel:p0'), true); assert.equal(rt.openPanelChild('p' + (MAX_CHILDREN + 1)), true);
  rt.stop();
});

test('running indicator is derived only for the current conversation root and follows status changes', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  assert.equal(rt.isTabRunning(BASE_TAB), false);
  fake.setRunning('s1', true); assert.equal(rt.isTabRunning(BASE_TAB), true);
  fake.setRunning('s1', false); fake.setRunning('s2', true); fake.setProjection('s1', [{ id: 's2' }]);
  assert.equal(rt.isTabRunning(BASE_TAB), true);
  rt.leftNav('panel:plugins'); assert.equal(rt.isTabRunning(BASE_TAB), false);
  rt.leftNav('conversation:s1'); fake.setRunning('s2', false); assert.equal(rt.isTabRunning(BASE_TAB), false);
  rt.stop();
});

test('legacy DSH 0.3 dotted sessionStatus service still drives running state when the 0.4 service is absent', () => {
  const fake = createFakeContext();
  const originalGet = fake.ctx.get.bind(fake.ctx);
  fake.ctx.get = function (name) {
    if (name === 'uiSession:sessionStatus') return undefined;
    if (name === 'uiSession.sessionStatus') return fake.statusObs;
    return originalGet(name);
  };
  delete fake.ctx.uiSession.sessionStatus;
  const rt = createRuntime(fake);
  assert.equal(rt.isTabRunning(BASE_TAB), false);
  fake.setRunning('s1', true); assert.equal(rt.isTabRunning(BASE_TAB), true);
  fake.setRunning('s1', false); assert.equal(rt.isTabRunning(BASE_TAB), false);
  rt.stop();
});

test('a late-arriving session-status provider refreshes running state after optional injection', () => {
  const fake = createFakeContext();
  const originalGet = fake.ctx.get.bind(fake.ctx);
  let available = false;
  fake.ctx.get = function (name) { if (name === 'uiSession:sessionStatus') return available ? fake.statusObs : undefined; return originalGet(name); };
  delete fake.ctx.uiSession.sessionStatus;
  const rt = createRuntime(fake);
  assert.equal(rt.isTabRunning(BASE_TAB), false);
  let emitted = 0; const off = rt.subscribe(function () { emitted += 1; });
  fake.setRunning('s1', true);
  assert.equal(rt.isTabRunning(BASE_TAB), false, 'no provider is bound before registration');
  available = true; fake.ctx.uiSession.sessionStatus = fake.statusObs;
  assert.equal(rt.refreshSessionStatusSource(), true);
  assert.ok(emitted >= 1, 'late provider refresh emits a state update');
  assert.equal(rt.isTabRunning(BASE_TAB), true);
  fake.setRunning('s1', false); assert.equal(rt.isTabRunning(BASE_TAB), false);
  off(); rt.stop();
});

test('stop releases listeners, dynamic slots and native terminals; calls after stop are inert', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins'); rt.openNativeAction('terminal'); const child = rt.getSnapshot().children[0].id;
  const countsBefore = fake.listenerCounts(); assert.ok(countsBefore.openTabs > 0); assert.equal(fake.dynamicMain.length, 1);
  rt.stop(); const counts = fake.listenerCounts();
  for (const [name, count] of Object.entries(counts)) assert.equal(count, 0, name + ' listener still attached');
  assert.equal(fake.dynamicMain.length, 0); assert.ok(fake.terminals.closed.length >= 1);
  assert.equal(rt.closeTab(child), false); assert.equal(rt.openPanelChild('alpha'), false); assert.equal(rt.leftNav('panel:github'), false);
  rt.stop();
});

test('the global native-tab cap blocks new terminals but never evicts or closes existing ones', () => {
  const fake = createFakeContext(); const rt = createRuntime(fake);
  rt.leftNav('panel:plugins');
  const ids = [];
  for (let i = 0; i < 6; i += 1) { assert.equal(rt.openNativeAction('terminal'), true); ids.push(rt.getSnapshot().active); }
  assert.equal(rt.getSnapshot().liveNativeCount, 6); assert.equal(rt.openNativeAction('terminal'), false); assert.equal(rt.openNativeAction('browser'), false);
  assert.equal(fake.terminals.closed.length, 0); assert.equal(rt.getSnapshot().children.length, 6); assert.equal(fake.dynamicMain.length, 6);
  assert.equal(rt.closeTab(ids[5]), true); assert.equal(rt.getSnapshot().liveNativeCount, 5); assert.equal(fake.terminals.closed.length, 1);
  assert.equal(rt.openNativeAction('terminal'), true); assert.equal(rt.getSnapshot().liveNativeCount, 6);
  rt.stop();
});
