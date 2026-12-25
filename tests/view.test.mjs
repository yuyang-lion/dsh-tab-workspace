import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1:56247/', pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true, writable: true });
globalThis.HTMLElement = dom.window.HTMLElement; globalThis.Node = dom.window.Node; globalThis.MouseEvent = dom.window.MouseEvent; globalThis.KeyboardEvent = dom.window.KeyboardEvent; globalThis.Event = dom.window.Event; globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = (await import('react')).default;
const ReactDOM = (await import('react-dom')).default ?? (await import('react-dom'));
const { createRoot } = await import('react-dom/client');
const { act } = React;
const { zh, en } = await import('../src/i18n.js');
const { zh: handoffZh, en: handoffEn } = await import('../src/handoff/i18n.js');
const { STORAGE_KEY, MAX_CHILDREN } = await import('../src/state.js');
const bundleSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const t = (key) => zh[key] || en[key] || key;
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
function mouse(type, init) { return new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, ...(init || {}) }); }
function keyEvent(key, init) { return new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...(init || {}) }); }
function makeObservable(initial) { let value = initial; const listeners = new Set(); return { getSnapshot() { return value; }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, set(next) { value = next; for (const fn of Array.from(listeners)) fn(); }, peek() { return value; }, emit() { for (const fn of Array.from(listeners)) fn(); }, get size() { return listeners.size; } }; }

function makeNativeHarness(options) {
  const kinds = (options.nativeKinds ?? ['terminal', 'browser']).slice();
  const guide = options.guides ?? { terminal: true, browser: true };
  let shellLoader = options.launchShells;
  const registryListeners = new Set(); const catalogListeners = new Set();
  const shellsCalls = []; const shellSelections = []; const terminalViews = []; const terminalCloses = []; const browserInjects = []; const browserMounts = []; const retainCalls = [];
  let nextTerminal = 0; let shellRequests = 0;
  const openTabs = makeObservable(options.openTabs ?? [{ sessionId: 'session-main', tabId: 'sidebar-1', kind: 'guide', contentId: 'guide' }]);
  const sidebarRight = { mounted: { getSnapshot() { return 'session-main'; } }, openTabs, openTabIn(...args) { throw new Error('must not open right sidebar tab via ' + JSON.stringify(args)); }, openTabFromTarget(...args) { throw new Error('must not open right sidebar target'); }, openTab(...args) { throw new Error('must not open right sidebar tab'); } };
  const sidebarRightTabs = { get(kind) { return kinds.includes(kind) && guide[kind] ? { kind, guide: [{ id: 'new' }] } : undefined; }, subscribe(fn) { registryListeners.add(fn); return () => registryListeners.delete(fn); } };
  const catalog = options.shortcutCatalog ?? [{ id: 'terminal.new', keys: ['⌃', '`'], aria: 'Control+Backquote' }, { id: 'browser.new', keys: ['⌘', 'T'], aria: 'Meta+T' }];
  const shortcuts = { catalog: { getSnapshot() { return catalog; }, subscribe(fn) { catalogListeners.add(fn); return () => catalogListeners.delete(fn); } } };
  const browserInjected = { keyedHooks: { browserState() { return undefined; } }, mount(req) { browserMounts.push(req); return () => {}; }, loadUrl() {}, restore() {}, goBack() {}, goForward() {}, reload() {}, setSandbox() {} };
  const terminalBody = { options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal' }, locale: 'sidebarTerminal', component: function FakeTerminalBody() { return null; } };
  const browserBody = { options: { key: '@deepseek-ai/dsh-client-ui-sidebar-browser' }, locale: 'sidebarBrowser', store: {}, component: function FakeBrowserBody() { return null; }, inject(sessionId, actions) { browserInjects.push({ sessionId, actions }); return browserInjected; } };
  const webTerminals = { view(sessionId, key, contentId, terminalId, shellPath) { const view = { id: 'host-terminal-' + (++nextTerminal), state: makeObservable({ writable: true }), mount() { return () => {}; }, close: async () => {} }; terminalViews.push({ sessionId, key, contentId, terminalId, shellPath, view }); return view; }, close(sessionId, key, contentId, terminalId) { terminalCloses.push({ sessionId, key, contentId, terminalId }); }, launchShells(sessionId, signal) { shellsCalls.push({ sessionId, signal }); shellRequests += 1; if (typeof shellLoader === 'function') return shellLoader(sessionId, signal, shellRequests); return Promise.resolve({ shells: options.shells ?? [{ name: 'zsh', path: '/bin/zsh' }, { name: 'bash', path: '/bin/bash' }], selectedShell: options.selectedShell ?? '/bin/zsh' }); }, selectShell(path) { shellSelections.push(path); shellsCalls.push({ kind: 'selectShell', path }); }, retainTabs(tabs) { retainCalls.push(tabs.map(function (tab) { return { ...tab }; })); } };
  return { services: { sidebarRight, sidebarRightTabs, shortcuts, webTerminals }, bodyEntries: [terminalBody, browserBody], shellsCalls, shellSelections, terminalViews, terminalCloses, browserInjects, browserMounts, retainCalls, openTabs, setShellLoader(fn) { shellLoader = fn; }, get shellRequests() { return shellRequests; } };
}

async function createHarness(options = {}) {
  document.body.innerHTML = [
    '<div id="frame">',
    '  <aside id="sidebar"><div data-sidebar-scrollport>',
    '    <nav aria-label="全局面板">',
    '      <div><button type="button" id="nav-plugins" aria-label="插件"><span>插件</span></button></div>',
    '      <div><button type="button" id="nav-github" aria-label="GitHub"><span>GitHub</span></button></div>',
    '      <div><button type="button" id="nav-alpha" aria-label="Alpha"><span>Alpha</span></button></div>',
    '    </nav>',
    '    <div role="tree">',
    '      <div id="row-session-main" data-row-key="session:session-main" role="treeitem" tabindex="0" aria-selected="true"><span>会话一</span></div>',
    '      <div id="row-session-second" data-row-key="session:session-second" role="treeitem" tabindex="0" aria-selected="false"><span>会话二</span></div>',
    '    </div>',
    '  </div></aside>',
    '  <main id="center">',
    '    <header id="conversation-header" data-window-drag><div class="titleRow"><div class="titleCluster"><span id="native-title">会话一</span><span id="ptc-chip">PTC 模式</span><div id="header-actions"></div></div><div id="native-tools">list clock more</div></div>',
    '      <div class="tabs"><div data-conversation-tabs role="tablist"><button type="button" role="tab" aria-selected="true">对话</button><button type="button" role="tab" aria-selected="false">轨迹</button><button type="button" role="tab" aria-selected="false">上下文</button></div></div>',
    '    </header>',
    '    <div data-global-panel></div>',
    '  </main>',
    '  <div data-shell-overlay><div id="root"></div></div>',
    '</div>'
  ].join('\n');
  dom.window.localStorage.clear();
  if (options.preserveStorage) { for (const [k, value] of Object.entries(options.preserveStorage)) dom.window.localStorage.setItem(k, value); }
  const initialSession = options.session ?? 'session-main';
  let currentSession = initialSession;
  let activePanelId = options.active ?? null;
  const layoutObs = makeObservable({ activePanelId });
  const adapterCurrent = makeObservable({ key: currentSession });
  const panels = [
    { id: 'plugins', label: () => '插件', order: 20, icon: function PluginIcon(props) { return React.createElement('svg', { 'data-test-icon': 'plugins', width: props.size }); } },
    { id: 'github', label: () => 'GitHub', order: 10, icon: function GithubIcon() { return React.createElement('svg', { 'data-test-icon': 'github' }); } },
    { id: 'alpha', label: () => 'Alpha', order: 30, icon: null }
  ];
  const sidebarEntries = panels.map((p) => ({ options: { id: p.id, label: p.label, order: p.order }, component: p.icon }));
  let sessionList = { ids: ['session-main', 'session-second'], byId: { 'session-main': { id: 'session-main', displayTitle: '会话一', retainedBy: { mainView: currentSession === 'session-main' ? 1 : 0 }, running: false }, 'session-second': { id: 'session-second', displayTitle: '会话二', retainedBy: { mainView: currentSession === 'session-second' ? 1 : 0 }, running: false } }, projectionsBySession: {} };
  let statuses = new Map([[ 'session-main', { running: false } ], [ 'session-second', { running: false } ]]);
  const sessionsList = makeObservable(sessionList); const statusObs = makeObservable(statuses); const localeObs = makeObservable({ revision: 0 });
  const dynamicMain = []; const mainListeners = new Set(); const sidebarListeners = new Set();
  const selectCalls = []; const openSessionCalls = [];
  function emitMain() { for (const fn of Array.from(mainListeners)) fn(); }
  const nativeHarness = options.native ? makeNativeHarness(options) : null;
  const registrations = {}; const registeredBySlot = new Map(); const effects = [];
  const conversationNodeDefinitions = []; const shortcutRegistrations = [];
  const shortcutCatalog = makeObservable([]);
  const uiWorkspace = { openSession(target) { openSessionCalls.push(target); currentSession = target; adapterCurrent.set({ key: target }); sessionList = { ...sessionList, byId: Object.fromEntries(Object.entries(sessionList.byId).map(([id, row]) => [id, { ...row, retainedBy: { mainView: id === target ? 1 : 0 } }])) }; sessionsList.set(sessionList); if (activePanelId !== null) { activePanelId = null; layoutObs.set({ activePanelId: null }); } } };
  const ctx = {
    get(name) { if (name === 'sessions') return { list: sessionsList }; if (name === 'uiSession:sessionStatus') return statusObs; if (name === 'uiWorkspace') return uiWorkspace; if (nativeHarness && Object.prototype.hasOwnProperty.call(nativeHarness.services, name)) return nativeHarness.services[name]; return undefined; },
    sessions: { list: sessionsList },
    uiConversation: { events: { register(definition) { conversationNodeDefinitions.push(definition); return function () { const i = conversationNodeDefinitions.indexOf(definition); if (i !== -1) conversationNodeDefinitions.splice(i, 1); }; } } },
    shortcuts: { catalog: shortcutCatalog, register(command) { shortcutRegistrations.push(command); shortcutCatalog.set([{ id: command.id, keys: ['⌘', '⇧', 'K'] }]); return function () { const i = shortcutRegistrations.indexOf(command); if (i !== -1) shortcutRegistrations.splice(i, 1); shortcutCatalog.set([]); }; } },
    uiSession: { adapter: { current: adapterCurrent }, sessionStatus: statusObs },
    locale: { register() { return () => {}; }, subscribe: localeObs.subscribe, bind() { return t; } },
    effect(callback) { const off = callback(); if (typeof off === 'function') effects.push(off); },
    layout: { panelInfo: layoutObs, selectPanel(id) { if (id !== null && !panels.some(p => p.id === id) && !dynamicMain.some(e => e.options.key === id)) throw new Error('main panel not registered ' + id); selectCalls.push(id); activePanelId = id; layoutObs.set({ activePanelId: id }); } },
    slots: {
      inject(name, callback) { const off = callback(); return function () { if (typeof off === 'function') off(); }; },
      register(entryOptions, component) {
        if (entryOptions && entryOptions.name === 'main') { const entry = { options: entryOptions, component }; dynamicMain.push(entry); emitMain(); return function () { const i = dynamicMain.indexOf(entry); if (i !== -1) dynamicMain.splice(i, 1); emitMain(); }; }
        const registration = { options: entryOptions, component, dispose: null }; let live = true;
        const name = entryOptions.name;
        const list = registeredBySlot.get(name) || []; list.push(registration); registeredBySlot.set(name, list);
        if (!registrations[name]) registrations[name] = registration;
        registration.dispose = function () {
          if (!live) return; live = false;
          const entries = registeredBySlot.get(name) || []; const index = entries.indexOf(registration); if (index !== -1) entries.splice(index, 1);
          if (registrations[name] === registration) { if (entries.length > 0) registrations[name] = entries[0]; else delete registrations[name]; }
        };
        return registration.dispose;
      },
      subscribe(key, fn) { const set = key === 'main' ? mainListeners : key === 'sidebar.panellist' ? sidebarListeners : null; if (set) { set.add(fn); return () => set.delete(fn); } return () => {}; },
      entriesOfSlot(key) { if (key === 'main') return panels.map(p => ({ options: { key: p.id } })).concat(dynamicMain); if (key === 'sidebar.panellist') return sidebarEntries; if (key === 'sidebar.right.pane.tab' && nativeHarness) return nativeHarness.bodyEntries; return []; }
    }
  };
  if (nativeHarness) { panelNativeListeners(); }
  function panelNativeListeners() { void 0; }
  for (const p of panels) { const button = document.getElementById('nav-' + p.id); button.addEventListener('click', () => ctx.layout.selectPanel(p.id)); }
  for (const id of ['session-main', 'session-second']) { const row = document.getElementById('row-' + id); row.addEventListener('click', function (event) { if (event.target && event.target.closest && event.target.closest('button')) return; uiWorkspace.openSession(id); }); row.addEventListener('keydown', function (event) { if (event.target !== row || (event.key !== 'Enter' && event.key !== ' ')) return; event.preventDefault(); uiWorkspace.openSession(id); }); }
  let definition = null; dom.window.__ModuleLoader__ = { load(value) { definition = value; } };
  try { new Function('window', bundleSource)(dom.window); } finally { delete dom.window.__ModuleLoader__; }
  const plugin = definition.factory(function (id) { if (id === 'react') return React; if (id === 'react-dom') return ReactDOM; throw new Error('unexpected external import ' + id); });
  plugin.apply(ctx);
  assert.ok(registrations['shell.overlay'], 'overlay slot registered'); assert.ok(registrations['conversation.session.header.actions'], 'header action slot registered');
  const overlayEntries = registeredBySlot.get('shell.overlay') || [];
  const barRegistration = overlayEntries.find(function (entry) { return entry.options.id === 'tab-workspace-bar'; }) || overlayEntries[0];
  const overviewRegistration = overlayEntries.find(function (entry) { return entry.options.id === 'tab-workspace-overview'; });
  const runtime = barRegistration.options.inject().tabWorkspaceRuntime;
  const root = createRoot(document.getElementById('root')); const headerRoot = createRoot(document.getElementById('header-actions'));
  const overviewContainer = document.createElement('div'); overviewContainer.id = 'overview-root'; document.body.appendChild(overviewContainer);
  const overviewRoot = createRoot(overviewContainer);
  async function renderAll() {
    await act(async () => {
      root.render(React.createElement(barRegistration.component, { tabWorkspaceRuntime: runtime, t }));
      if (overviewRegistration) overviewRoot.render(React.createElement(overviewRegistration.component, { ...overviewRegistration.options.inject(), tabWorkspaceRuntime: runtime, t }));
      const header = registrations['conversation.session.header.actions'];
      const props = header.options.inject(options.session ?? 'session-main');
      headerRoot.render(React.createElement(header.component, { ...props, tabWorkspaceRuntime: runtime, t }));
    });
  }
  await renderAll();
  const h = {
    dom, ctx, runtime, root, headerRoot, native: nativeHarness, selectCalls, openSessionCalls, t,
    get registrations() { return registrations; },
    registrationsOf(name) { return (registeredBySlot.get(name) || []).slice(); },
    get conversationNodeDefinitions() { return conversationNodeDefinitions; },
    get shortcutRegistrations() { return shortcutRegistrations; },
    get mainRegistrations() { return dynamicMain; },
    rootContainer: () => document.getElementById('root'),
    headerContainer: () => document.getElementById('header-actions'),
    bar: () => document.querySelector('#root .dsh-tabw-bar'),
    labels() { return Array.from(document.querySelectorAll('.dsh-tabw-tab .dsh-tabw-label')).map(el => el.textContent); },
    activeLabel() { const el = document.querySelector('.dsh-tabw-tab[data-active="true"] .dsh-tabw-label'); return el ? el.textContent : null; },
    tabButtons() { return Array.from(document.querySelectorAll('.dsh-tabw-tab [role="tab"]')); },
    addButtons() { return Array.from(document.querySelectorAll('.dsh-tabw-add')); },
    addButton() { return h.bar() ? h.bar().querySelector('.dsh-tabw-add') : (document.querySelector('#header-actions .dsh-tabw-add')); },
    picker() { return document.querySelector('.dsh-tabw-picker'); },
    menuRows() { return Array.from(document.querySelectorAll('.dsh-tabw-menuItem')); },
    async run(fn) { await act(async () => { fn(); await tick(0); }); },
    async settle(ms = 5) { await act(async () => { await tick(ms); await Promise.resolve(); await Promise.resolve(); }); },
    async click(el) { assert.ok(el, 'click target exists'); await act(async () => { el.dispatchEvent(mouse('click', { button: 0 })); await tick(5); }); },
    async key(el, key, init = {}) { await act(async () => { el.dispatchEvent(keyEvent(key, init)); await tick(0); }); },
    async clickPanel(id) { await h.click(document.getElementById('nav-' + id)); },
    async clickSession(id) { await h.click(document.getElementById('row-' + id)); },
    stored() { const raw = dom.window.localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; },
    async setRunning(id, running) { await act(async () => { statuses = new Map(statuses); statuses.set(id, { running }); statusObs.set(statuses); }); },
    async dispose() { await act(async () => { headerRoot.unmount(); overviewRoot.unmount(); root.unmount(); }); for (const off of effects.splice(0).reverse()) { try { off(); } catch (error) {} } for (const list of registeredBySlot.values()) for (const r of list.slice()) { try { if (r && r.dispose) r.dispose(); } catch (error) {} } }
  };
  return h;
}

test('conversation root uses native header plus only: no overlay strip, no duplicate title and the first native view tab is hidden', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  assert.equal(h.bar(), null); assert.equal(h.labels().length, 0);
  const group = document.querySelector('[data-dsh-tabw-header-actions]'); assert.ok(group, 'header action group rendered');
  assert.equal(group.querySelectorAll('.dsh-tabw-add').length, 1); assert.equal(group.querySelectorAll('.dsh-tabw-tab').length, 0);
  assert.ok(document.getElementById('ptc-chip').compareDocumentPosition(group) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'plus group comes after PTC');
  const viewTabs = Array.from(document.querySelectorAll('[data-conversation-tabs] > [role="tab"]')); assert.deepEqual(viewTabs.map(el => el.textContent), ['对话', '轨迹', '上下文']);
  assert.equal(dom.window.getComputedStyle(viewTabs[0]).display, 'none'); assert.notEqual(dom.window.getComputedStyle(viewTabs[1]).display, 'none');
  assert.equal(document.querySelector('#root .dsh-tabw-bar'), null);
});

test('clicking a left menu displays only that context own root tab and places the strip above the panel', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.clickPanel('plugins');
  assert.ok(h.bar()); assert.deepEqual(h.labels(), ['插件']); assert.equal(h.activeLabel(), '插件');
  assert.equal(h.tabButtons().length, 1); assert.equal(h.tabButtons()[0].getAttribute('aria-selected'), 'true');
  assert.equal(document.querySelector('.dsh-tabw-tab[data-pinned="true"] .dsh-tabw-close'), null);
  assert.equal(document.querySelector('[data-dsh-tabw-header-actions]'), null);
  assert.equal(document.querySelector('#root [data-test-icon="plugins"]') !== null, true);
  assert.equal(document.getElementById('center').getAttribute('data-dsh-tabw-center'), 'true');
  assert.equal(h.bar().getAttribute('data-placed'), 'true');
  assert.equal(h.stored().lastContext, 'panel:plugins');
});

test('+ picker adds a panel child to the current context, marks it open and Escape returns focus to the trigger', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.clickPanel('plugins'); const add = h.addButton(); await h.click(add);
  let rows = h.menuRows(); assert.deepEqual(rows.map(r => r.querySelector('.dsh-tabw-menuLabel').textContent), ['GitHub', 'Alpha']);
  assert.equal(document.activeElement, rows[0], 'first picker row focused');
  await h.click(rows[0]);
  assert.deepEqual(h.labels(), ['插件', 'GitHub']); assert.equal(h.activeLabel(), 'GitHub'); assert.equal(h.tabButtons().length, 2);
  assert.deepEqual(h.stored().contexts['panel:plugins'], { tabs: [{ id: 'panel:github', kind: 'panel', panelId: 'github' }], active: 'panel:github' });
  await h.click(h.addButton()); rows = h.menuRows();
  assert.equal(rows.find(r => r.textContent.includes('GitHub')).textContent.includes('已打开'), true);
  await h.click(rows.find(r => r.textContent.includes('GitHub')));
  assert.deepEqual(h.labels(), ['插件', 'GitHub']);
  await h.click(h.addButton());
  assert.ok(h.picker()); await h.key(h.picker().querySelector('.dsh-tabw-menuItem'), 'Escape');
  assert.equal(h.picker(), null); assert.equal(document.activeElement, h.addButton());
});

test('clicking the left GitHub row opens GitHub own context instead of merging with the + GitHub child; returning restores the child', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.clickPanel('plugins'); await h.click(h.addButton()); await h.click(h.menuRows().find(r => r.textContent.includes('GitHub')));
  assert.deepEqual(h.labels(), ['插件', 'GitHub']);
  await h.clickPanel('github');
  assert.deepEqual(h.labels(), ['GitHub']); assert.equal(h.activeLabel(), 'GitHub'); assert.equal(h.tabButtons().length, 1);
  assert.equal(h.stored().lastContext, 'panel:github');
  await h.clickPanel('plugins');
  assert.deepEqual(h.labels(), ['插件', 'GitHub']); assert.equal(h.activeLabel(), 'GitHub');
  await h.clickPanel('plugins');
  assert.deepEqual(h.labels(), ['插件', 'GitHub']); assert.equal(h.activeLabel(), '插件');
});

test('a + child of a conversation appears beside PTC after switching back to root and reopens the conversation layout', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  const add = document.querySelector('#header-actions .dsh-tabw-add'); assert.ok(add); await h.click(add);
  const rows = h.menuRows(); assert.deepEqual(rows.map(r => r.querySelector('.dsh-tabw-menuLabel').textContent), ['GitHub', '插件', 'Alpha']);
  await h.click(rows[0]);
  assert.ok(h.bar()); assert.deepEqual(h.labels(), ['会话一', 'GitHub']); assert.equal(h.activeLabel(), 'GitHub');
  assert.equal(document.querySelector('[data-dsh-tabw-header-actions]'), null); assert.equal(h.stored().lastContext, 'conversation:session-main');
  await h.click(h.tabButtons()[0]);
  assert.equal(h.bar(), null); assert.deepEqual(h.labels(), ['GitHub']);
  const chip = document.querySelector('[data-dsh-tabw-header-actions] .dsh-tabw-headerTab .dsh-tabw-select'); assert.ok(chip);
  assert.equal(chip.textContent, 'GitHub');
  await h.click(chip); assert.ok(h.bar()); assert.deepEqual(h.labels(), ['会话一', 'GitHub']); assert.equal(h.activeLabel(), 'GitHub');
  await h.click(h.tabButtons()[0]); assert.equal(h.bar(), null);
});

test('session rows switch whole contexts; returning reopens the saved child and re-clicking the same row returns to root', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.click(document.querySelector('#header-actions .dsh-tabw-add')); await h.click(h.menuRows().find(r => r.textContent.includes('GitHub')));
  assert.deepEqual(h.labels(), ['会话一', 'GitHub']);
  await h.clickSession('session-second');
  assert.equal(h.bar(), null); assert.equal(h.labels().length, 0); assert.equal(h.stored().lastContext, 'conversation:session-second');
  await h.clickSession('session-main');
  assert.deepEqual(h.labels(), ['会话一', 'GitHub']); assert.equal(h.activeLabel(), 'GitHub'); assert.equal(h.stored().lastContext, 'conversation:session-main');
  await h.clickSession('session-main');
  assert.equal(h.bar(), null); assert.deepEqual(h.labels(), ['GitHub']);
});

test('arrow/Home/End/Delete operate inside the context, closing hands focus to the new active tab and context menu can reopen it', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.clickPanel('plugins');
  await h.click(h.addButton()); await h.click(h.menuRows().find(r => r.textContent.includes('GitHub')));
  await h.click(h.addButton()); await h.click(h.menuRows().find(r => r.textContent.includes('Alpha')));
  assert.deepEqual(h.labels(), ['插件', 'GitHub', 'Alpha']); assert.equal(h.activeLabel(), 'Alpha');
  let buttons = h.tabButtons(); assert.equal(buttons.length, 3); buttons[2].focus();
  await h.key(buttons[2], 'ArrowLeft'); assert.equal(h.activeLabel(), 'GitHub'); assert.equal(document.activeElement.textContent, 'GitHub');
  await h.key(document.activeElement, 'End'); assert.equal(h.activeLabel(), 'Alpha'); assert.equal(document.activeElement.textContent, 'Alpha');
  await h.key(document.activeElement, 'Home'); assert.equal(h.activeLabel(), '插件'); assert.equal(document.activeElement.textContent, '插件');
  await h.key(document.activeElement, 'End'); assert.equal(h.activeLabel(), 'Alpha');
  const beforeClose = h.selectCalls.length; await h.key(document.activeElement, 'Delete');
  assert.deepEqual(h.labels(), ['插件', 'GitHub']); assert.equal(h.activeLabel(), 'GitHub'); assert.ok(h.selectCalls.length > beforeClose);
  assert.equal(document.activeElement, h.tabButtons()[1], 'focus follows the newly active neighbour');
  const github = document.querySelector('.dsh-tabw-tab[data-dsh-tabw-tab="panel:github"] .dsh-tabw-select');
  await act(async () => { github.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 80 })); await tick(0); });
  let items = Array.from(document.querySelectorAll('.dsh-tabw-contextItem'));
  assert.deepEqual(items.map(i => i.textContent), ['关闭标签页', '重新打开关闭的标签页']);
  await h.key(items[0], 'Escape'); assert.equal(document.querySelector('.dsh-tabw-contextMenu'), null); assert.equal(document.activeElement, github);
  await act(async () => { github.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 80 })); await tick(0); });
  await h.click(Array.from(document.querySelectorAll('.dsh-tabw-contextItem')).find(i => i.textContent === '重新打开关闭的标签页'));
  assert.deepEqual(h.labels(), ['插件', 'GitHub', 'Alpha']); assert.equal(h.activeLabel(), 'Alpha');
  const closeGithub = document.querySelector('.dsh-tabw-tab[data-dsh-tabw-tab="panel:github"] .dsh-tabw-close'); const beforeInactive = h.selectCalls.length;
  await h.click(closeGithub); assert.deepEqual(h.labels(), ['插件', 'Alpha']); assert.equal(h.activeLabel(), 'Alpha'); assert.equal(h.selectCalls.length, beforeInactive);
});

test('native + actions create context children with real DSH bodies, survive context switches and release on close', async (t) => {
  const h = await createHarness({ native: true }); t.after(() => h.dispose());
  await h.clickPanel('plugins'); await h.click(h.addButton());
  let menuLabels = h.menuRows().map(r => (r.querySelector('.dsh-tabw-menuLabel') || r).textContent);
  assert.deepEqual(menuLabels, ['新建终端', '新建浏览器', 'GitHub', 'Alpha']);
  assert.equal(document.querySelector('.dsh-tabw-menuSection').textContent, '新建内容');
  await h.click(document.querySelector('[data-dsh-tabw-action="new-terminal"]'));
  assert.deepEqual(h.labels(), ['插件', '终端']); assert.equal(h.activeLabel(), '终端'); assert.equal(h.picker(), null);
  assert.equal(h.mainRegistrations.length, 1); assert.equal(h.native.terminalViews.length, 1); assert.equal(h.native.terminalViews[0].sessionId, 'session-main');
  assert.equal(h.mainRegistrations[0].options.key, h.runtime.getSnapshot().children[0].id);
  assert.equal(JSON.stringify(h.stored()).includes('tabw:'), false); assert.equal(h.stored().contexts['panel:plugins'], undefined);
  await h.click(h.addButton()); await h.click(document.querySelector('[data-dsh-tabw-action="new-browser"]'));
  assert.deepEqual(h.labels(), ['插件', '终端', '浏览器']); assert.equal(h.activeLabel(), '浏览器');
  assert.equal(h.mainRegistrations.length, 2); assert.equal(h.native.browserInjects.length, 1); assert.equal(h.native.terminalCloses.length, 0);
  await h.clickPanel('github'); assert.deepEqual(h.labels(), ['GitHub']); assert.equal(h.native.terminalCloses.length, 0); assert.equal(h.mainRegistrations.length, 2);
  await h.clickPanel('plugins'); assert.deepEqual(h.labels(), ['插件', '终端', '浏览器']); assert.equal(h.activeLabel(), '浏览器'); assert.equal(h.native.terminalCloses.length, 0);
  const children = h.runtime.getSnapshot().children; const terminalId = children.find(c => c.kind === 'terminal').id; const browserId = children.find(c => c.kind === 'browser').id;
  await h.click(document.querySelector('.dsh-tabw-tab[data-dsh-tabw-tab="' + browserId + '"] .dsh-tabw-close'));
  assert.deepEqual(h.labels(), ['插件', '终端']); assert.equal(h.activeLabel(), '终端'); assert.equal(h.mainRegistrations.length, 1);
  await h.click(document.querySelector('.dsh-tabw-tab[data-dsh-tabw-tab="' + terminalId + '"] .dsh-tabw-close'));
  assert.deepEqual(h.labels(), ['插件']); assert.equal(h.activeLabel(), '插件'); assert.equal(h.mainRegistrations.length, 0); assert.equal(h.native.terminalCloses.length, 1);
  assert.equal(h.runtime.hasClosedTab(), false);
});

test('Shell submenu lists DSH shells, applies the selected bash path and surfaces failure with retry', async (t) => {
  let attempts = 0; const loader = function () { attempts += 1; if (attempts === 1) return Promise.reject(new Error('nope')); return Promise.resolve({ shells: [{ name: 'bash', path: '/bin/bash' }], selectedShell: '/bin/bash' }); };
  const h = await createHarness({ native: true, launchShells: loader }); t.after(() => h.dispose());
  await h.clickPanel('plugins'); await h.click(h.addButton());
  const toggle = document.querySelector('.dsh-tabw-shellToggle'); assert.ok(toggle); await h.click(toggle); await h.settle(10);
  let alert = document.querySelector('.dsh-tabw-shellStatus[role="alert"]'); assert.equal(alert.textContent, 'Shell 列表加载失败');
  const retry = document.querySelector('.dsh-tabw-shellRetry'); assert.equal(document.activeElement, retry); await h.click(retry); await h.settle(10);
  const choices = Array.from(document.querySelectorAll('.dsh-tabw-shellChoice')); assert.equal(choices.length, 1); assert.equal(choices[0].textContent.includes('bash'), true);
  await h.click(choices[0]); await h.settle(5);
  assert.deepEqual(h.labels(), ['插件', '终端']); assert.equal(h.activeLabel(), '终端'); assert.equal(h.native.terminalViews.length, 1);
  assert.equal(h.native.terminalViews[0].shellPath, '/bin/bash'); assert.deepEqual(h.native.shellSelections, ['/bin/bash']); assert.equal(h.picker(), null);
});

test('native action group is hidden when no guide exists and never calls the right sidebar opener', async (t) => {
  const h = await createHarness({ native: true, guides: { terminal: false, browser: false } }); t.after(() => h.dispose());
  await h.clickPanel('plugins'); await h.click(h.addButton());
  assert.equal(document.querySelector('.dsh-tabw-menuSection'), null); assert.equal(document.querySelector('[data-dsh-tabw-native]'), null);
  assert.deepEqual(h.menuRows().map(r => r.querySelector('.dsh-tabw-menuLabel').textContent), ['GitHub', 'Alpha']);
});

test('running status updates the conversation root icon while a child is shown; panel contexts never inherit the spinner', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.click(document.querySelector('#header-actions .dsh-tabw-add')); await h.click(h.menuRows().find(r => r.textContent.includes('GitHub')));
  assert.ok(h.bar()); assert.equal(document.querySelector('.dsh-tabw-spinner'), null);
  await h.setRunning('session-main', true); await h.settle();
  const spinner = document.querySelector('.dsh-tabw-tab[data-pinned="true"] .dsh-tabw-spinner'); assert.ok(spinner);
  assert.equal(document.querySelector('.dsh-tabw-tab[data-pinned="true"] .dsh-tabw-select').getAttribute('aria-busy'), 'true');
  await h.setRunning('session-main', false); await h.settle(); assert.equal(document.querySelector('.dsh-tabw-spinner'), null);
  await h.setRunning('session-main', true); await h.settle(); await h.clickPanel('plugins');
  assert.equal(document.querySelector('.dsh-tabw-spinner'), null);
});

test('invalid persisted layout shows only the conversation header plus and does not crash the React tree', async (t) => {
  const h = await createHarness({ preserveStorage: { [STORAGE_KEY]: '{bad-json' } }); t.after(() => h.dispose());
  assert.equal(h.bar(), null); assert.ok(document.querySelector('#header-actions .dsh-tabw-add'));
  await h.clickPanel('plugins'); assert.ok(h.bar()); assert.deepEqual(h.labels(), ['插件']); assert.equal(h.stored().schema, 1);
});
test('a + global panel child keeps the logical left context highlighted, and its own left menu highlights normally', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  await h.clickPanel('plugins'); await h.click(h.addButton()); await h.click(h.menuRows().find(r => r.textContent.includes('Alpha')));
  const rootBtn = document.getElementById('nav-plugins'); const childBtn = document.getElementById('nav-alpha');
  assert.equal(rootBtn.parentElement.getAttribute('data-dsh-tabw-logical-root'), 'true');
  assert.equal(childBtn.parentElement.getAttribute('data-dsh-tabw-logical-inactive'), 'true');
  assert.equal(rootBtn.getAttribute('aria-current'), 'page'); assert.equal(childBtn.hasAttribute('aria-current'), false);
  assert.ok(Array.from(document.querySelectorAll('style')).some(s => s.textContent.includes("[data-dsh-tabw-logical-root='true']")));
  await h.clickPanel('alpha');
  assert.equal(childBtn.parentElement.getAttribute('data-dsh-tabw-logical-root'), 'true');
  assert.equal(childBtn.parentElement.hasAttribute('data-dsh-tabw-logical-inactive'), false);
  assert.equal(childBtn.getAttribute('aria-current'), 'page'); assert.equal(rootBtn.parentElement.hasAttribute('data-dsh-tabw-logical-root'), false);
  await h.clickPanel('plugins');
  assert.equal(rootBtn.parentElement.getAttribute('data-dsh-tabw-logical-root'), 'true');
  assert.equal(childBtn.parentElement.getAttribute('data-dsh-tabw-logical-inactive'), 'true');
});

test('conversation header + portals its picker out of the clipped title cluster and menu actions still work', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  const headerActions = document.getElementById('header-actions'); const add = headerActions.querySelector('.dsh-tabw-add'); assert.ok(add);
  await h.click(add);
  const picker = h.picker(); assert.ok(picker, 'picker opens from the native header +');
  assert.equal(picker.parentElement, document.body, 'picker is portaled to document.body, outside the overflow-clipped header');
  assert.equal(headerActions.contains(picker), false);
  assert.equal(picker.style.position, 'fixed'); assert.equal(picker.style.right, 'auto');
  assert.equal(document.activeElement, h.menuRows()[0], 'first portaled menu item receives focus');
  await h.click(h.menuRows()[0]);
  assert.equal(h.picker(), null); assert.deepEqual(h.labels(), ['会话一', 'GitHub']); assert.ok(h.bar());
});

test('conversation header picker follows its + anchor with fixed positioning, clamps at the viewport edge and closes on outside pointerdown', async (t) => {
  const h = await createHarness(); t.after(() => h.dispose());
  const add = document.querySelector('#header-actions .dsh-tabw-add'); assert.ok(add);
  const widthDescriptor = Object.getOwnPropertyDescriptor(dom.window, 'innerWidth');
  const heightDescriptor = Object.getOwnPropertyDescriptor(dom.window, 'innerHeight');
  let rect = { left: 600, right: 625, top: 13, bottom: 37, width: 25, height: 24 };
  Object.defineProperty(add, 'getBoundingClientRect', { configurable: true, value() { return { ...rect, x: rect.left, y: rect.top, toJSON() { return { ...rect }; } }; } });
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 1000 });
  Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 700 });
  t.after(() => {
    delete add.getBoundingClientRect;
    if (widthDescriptor) Object.defineProperty(dom.window, 'innerWidth', widthDescriptor); else delete dom.window.innerWidth;
    if (heightDescriptor) Object.defineProperty(dom.window, 'innerHeight', heightDescriptor); else delete dom.window.innerHeight;
  });
  await h.click(add);
  let picker = h.picker(); assert.ok(picker);
  assert.equal(picker.parentElement, document.body);
  assert.equal(picker.style.position, 'fixed');
  assert.equal(picker.style.left, '600px'); assert.equal(picker.style.top, '41px');
  assert.equal(picker.style.width, '280px'); assert.equal(picker.style.maxHeight, '440px');
  rect = { left: 980, right: 1005, top: 620, bottom: 644, width: 25, height: 24 };
  await h.run(() => dom.window.dispatchEvent(new dom.window.Event('resize')));
  assert.equal(picker.style.left, '712px', 'clamped inside the right edge');
  assert.equal(picker.style.top, '580px', 'clamped above the bottom edge');
  assert.equal(picker.style.maxHeight, '120px', 'height remains usable near the bottom');
  rect = { left: 600, right: 625, top: 13, bottom: 37, width: 25, height: 24 };
  await h.run(() => dom.window.dispatchEvent(new dom.window.Event('scroll')));
  assert.equal(picker.style.left, '600px'); assert.equal(picker.style.top, '41px');
  await h.run(() => document.body.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true })));
  assert.equal(h.picker(), null, 'outside pointerdown closes the portaled picker');
  await h.click(add); picker = h.picker(); assert.ok(picker);
  await h.key(picker.querySelector('.dsh-tabw-menuItem'), 'Escape');
  assert.equal(h.picker(), null); assert.equal(document.activeElement, add, 'Escape returns focus to the header +');
});

const handoffT = (key) => handoffZh[key] || handoffEn[key] || key;
const dialogueStart = (dialog) => dialog.querySelector('.aph-btn--primary');

async function mountMergedHandoff(h, options = {}) {
  const calls = { created: [], selections: [], prompts: [], releases: 0, fetch: [], retain: null, retainCalls: [] };
  const modelSnapshot = {
    status: 'ready',
    groups: [{ id: 'opencode-go', name: 'OpenCode Go', models: [{ id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1214', reasoning: { defaultEffort: 'high', efforts: [{ id: 'high', name: 'High' }, { id: 'low', name: 'Low' }] } }] }],
    current: { provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' }
  };
  const modelStore = { getSnapshot() { return modelSnapshot; }, subscribe() { return () => {}; } };
  const directory = { store: modelStore, async load() {}, async select(selection) { calls.selections.push(selection); return { ok: true }; } };
  h.ctx.modelDirectories = { directoryFor() { return directory; } };
  h.ctx.uiWorkspace = h.ctx.get('uiWorkspace');
  const entries = options.entries || [
    { type: 'event', event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'LATEST_INSTRUCTION_ONLY' }] } } },
    { type: 'event', event: { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'LATEST_REPORT_ONLY' }] } } } }
  ];
  h.ctx.sessions.binding = function () { return { eventSource: { getSnapshot() { return { entries }; } } }; };
  h.ctx.sessions.create = async function (options) { calls.created.push(options); return 'session-handoff-up'; };
  h.ctx.sessions.retain = function (id, opts) {
    calls.retain = { id, opts }; calls.retainCalls.push({ id, opts });
    return {
      ready: Promise.resolve({ session: { prompt: async function (content, mode) { calls.prompts.push({ content, mode, sessionId: id }); return { ok: true }; } } }),
      release: function () { calls.releases += 1; }
    };
  };
  const originalFetch = globalThis.fetch;
  const fence = String.fromCharCode(96).repeat(3);
  const markdown = '# 源会话\n\nSession file:\n\n' + fence + 'text\n/tmp/source.v4.jsonl.zstd\n' + fence + '\n\nFULL_SOURCE_ONLY_MARKER';
  globalThis.fetch = async function (url, init) {
    calls.fetch.push({ url: String(url), init });
    if (typeof options.fetch === 'function') {
      const handled = await options.fetch(String(url), init, calls);
      if (handled !== undefined) return handled;
    }
    if (String(url).includes('session.markdown')) return { ok: true, status: 200, text: async function () { return markdown; } };
    if (String(url).includes('handoff-title-refresh')) return { ok: true, status: 200, json: async function () { return { ok: true, title: '交接摘要标题', source: 'provider' }; } };
    if (String(url).includes('handoff-ledger')) return { ok: true, status: 200, json: async function () { return { ok: true, handoffs: [], returns: [] }; } };
    if (String(url).includes('handoff-link')) {
      const sent = init && init.body ? JSON.parse(init.body) : {};
      return { ok: true, status: 200, json: async function () { return { ok: true, created: true, handoff: { id: 'handoff-test', sourceSessionId: sent.sourceSessionId, targetSessionId: sent.targetSessionId, mode: sent.mode, createdAt: 1, returnId: null } }; } };
    }
    throw new Error('unexpected fetch ' + url);
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let unmounted = false;
  const app = { calls, root, container, unmount: async function () {
    if (unmounted) return; unmounted = true;
    await act(async function () { root.unmount(); });
    container.remove(); globalThis.fetch = originalFetch;
  } };
  const registration = h.registrations['conversation.session.header.utilities'];
  assert.ok(registration, 'merged bundle registers the handoff header utility');
  const props = registration.options.inject('session-main');
  const workspaces = { items: [{ workspaceId: 'ws-test', title: 'dsh-tab-workspace', path: '/tmp/work', sessionIds: ['session-main'] }] };
  await act(async function () {
    root.render(React.createElement(registration.component, { ...props, t: handoffT,
      useSessions: function (selector) { return selector(h.ctx.sessions.list.getSnapshot()); },
      useWorkspaces: function (selector) { return selector(workspaces); } }));
  });
  return app;
}

test('merged bundle handoff dialog starts a Latest-state session and requests its summary title', async (t) => {
  const h = await createHarness();
  const app = await mountMergedHandoff(h);
  t.after(async () => { await app.unmount(); await h.dispose(); });
  const trigger = document.querySelector('.aph-trigger:not(.aph-trigger--overview)'); assert.ok(trigger); assert.equal(trigger.getAttribute('title'), '交给其他智能体');
  await h.click(trigger); await h.settle();
  let dialog = document.querySelector('.aph-dialog'); assert.ok(dialog);
  assert.equal(dialog.querySelector('#aph-title').textContent, '交给其他智能体');
  assert.match(document.querySelector('.aph-lead').textContent, /来自 DeepSeek · 会话一/);
  assert.match(document.querySelectorAll('.aph-field-name')[0].textContent, /DeepSeek V4.1 Flash 1214/);
  const start = dialogueStart(dialog); assert.equal(start.disabled, false);
  await h.click(start);
  for (let i = 0; i < 40 && (!app.calls.prompts.length || !app.calls.fetch.some((r) => r.url.includes('handoff-title-refresh'))); i += 1) await h.settle(5);
  assert.deepEqual(app.calls.created, [{ workspaceId: 'ws-test' }]);
  assert.deepEqual(app.calls.selections[0], { provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' });
  assert.equal(app.calls.prompts.length, 1); assert.equal(app.calls.prompts[0].mode, 'queue');
  const prompt = app.calls.prompts[0].content[0].text;
  assert.match(prompt, /LATEST_INSTRUCTION_ONLY/); assert.match(prompt, /LATEST_REPORT_ONLY/);
  assert.match(prompt, /\/tmp\/source\.v4\.jsonl\.zstd/); assert.doesNotMatch(prompt, /<原会话完整记录>/); assert.doesNotMatch(prompt, /FULL_SOURCE_ONLY_MARKER/);
  assert.deepEqual(h.openSessionCalls, ['session-handoff-up']);
  const refresh = app.calls.fetch.find((r) => r.url.includes('handoff-title-refresh'));
  assert.equal(refresh.url, 'api/dsh-tab-workspace/handoff-title-refresh');
  assert.equal(refresh.init.method, 'POST'); assert.equal(refresh.init.headers['x-dsh-tab-workspace-action'], 'refresh-title');
  assert.deepEqual(JSON.parse(refresh.init.body), { sessionId: 'session-handoff-up' });
  await h.settle(); assert.equal(document.querySelector('.aph-dialog'), null, 'successful handoff closes the dialog');
});

test('merged bundle handoff dialog can select Full record and sends the complete transcript', async (t) => {
  const h = await createHarness();
  const app = await mountMergedHandoff(h);
  t.after(async () => { await app.unmount(); await h.dispose(); });
  await h.click(document.querySelector('.aph-trigger:not(.aph-trigger--overview)')); await h.settle();
  const fields = Array.from(document.querySelectorAll('.aph-field')); assert.equal(fields.length, 2);
  await h.click(fields[1]);
  const options = Array.from(document.querySelectorAll('.aph-context-option')); assert.equal(options.length, 2);
  assert.match(options[1].textContent, /完整记录/);
  await h.click(options[1]);
  assert.match(document.querySelectorAll('.aph-field')[1].textContent, /完整记录/);
  await h.click(dialogueStart(document.querySelector('.aph-dialog')));
  for (let i = 0; i < 40 && !app.calls.prompts.length; i += 1) await h.settle(5);
  assert.equal(app.calls.prompts.length, 1);
  const prompt = app.calls.prompts[0].content[0].text;
  assert.match(prompt, /<原会话完整记录>/); assert.match(prompt, /FULL_SOURCE_ONLY_MARKER/); assert.match(prompt, /\/tmp\/source\.v4\.jsonl\.zstd/);
  assert.equal(app.calls.releases, 1);
});

const jsonReply = (body) => ({ ok: true, status: 200, json: async function () { return body; } });
async function setControlValue(h, element, value) {
  const proto = element.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  await act(async function () {
    setter.call(element, value);
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await tick(5);
  });
}

test('workbench overview is read-only, filters and searches tabs, previews live state and jumps to a tag', async (t) => {
  const h = await createHarness({ native: true }); t.after(() => h.dispose());
  const runtime = h.runtime;
  const mainRow = h.ctx.sessions.list.getSnapshot().byId['session-main'];
  mainRow.cwd = '/work/dsh-tab-workspace'; mainRow.updatedAt = Date.now();
  await h.run(function () { assert.equal(runtime.openNativeAction('terminal'), true); });
  await h.settle(5);
  const terminalState = h.native.terminalViews[0].view.state;
  let renderRevision = 0;
  const setTerminal = async function (title, screen, extra) {
    renderRevision += 1;
    await act(async function () {
      terminalState.set({ phase: 'connected', writable: true, info: { state: 'running', title: title, cwd: '/work/project' }, render: { revision: renderRevision, frame: extra || { type: 'snapshot', screen: screen } } });
      await tick(90);
    });
  };
  await setTerminal('pnpm test --watch', '$ pnpm test --watch\n✓ 74 tests passed\nwatching for changes...');
  await h.clickPanel('plugins');
  await h.run(function () { assert.equal(runtime.openPanelChild('github'), true); });
  await h.settle(5);
  await h.run(function () { assert.equal(runtime.openNativeAction('browser'), true); });
  await h.settle(5);

  const command = h.shortcutRegistrations.find(function (entry) { return entry.id === 'tab-workspace.overview'; });
  assert.ok(command, 'overview shortcut registered through DSH shortcuts');
  assert.deepEqual(command.defaults['desktop:macos'], { code: 'KeyK', modifiers: ['primary', 'shift'] });
  assert.equal(command.resolve({ modal: null, region: 'page' }).status, 'handled');
  const storedBefore = dom.window.localStorage.getItem(STORAGE_KEY);
  const before = runtime.getSnapshot();
  await h.run(function () { command.resolve({ modal: null, region: 'page' }).run(); });
  await h.settle();
  const panel = document.querySelector('.tvo-panel'); assert.ok(panel, 'overview dialog opens explicitly');
  assert.equal(panel.querySelector('#tvo-title').textContent, '工作台总览');
  assert.match(panel.parentElement.querySelector('style').textContent, /body\[data-ds-dark-theme\] \.tvo-panel/, 'R1 overview has a DSH dark-theme palette');
  assert.equal(document.activeElement, panel, 'the R1 default state opens without the search focus ring');
  assert.match(panel.querySelector('.tvo-searchKbd').textContent, /^(⌘|Ctrl) K$/, 'the in-dialog focus hint matches the click-or-shortcut search behavior');
  assert.equal(panel.querySelector('.tvo-close').textContent.trim(), '×');
  assert.equal(panel.querySelector('.tvo-close').getAttribute('aria-label'), '关闭总览');
  assert.equal(panel.querySelector('.tvo-lead').textContent, '所有上下文仍在原地；这里只是临时导航层。');
  let groups = Array.from(panel.querySelectorAll('.tvo-group'));
  assert.equal(groups.length, 2);
  const pluginsGroup = groups.find(function (g) { return /插件/.test(g.textContent); }); const conversationGroup = groups.find(function (g) { return /会话一/.test(g.textContent); });
  assert.ok(pluginsGroup && conversationGroup);
  assert.match(pluginsGroup.textContent, /GitHub/); assert.match(pluginsGroup.textContent, /浏览器/); assert.match(pluginsGroup.textContent, /当前/);
  assert.match(conversationGroup.textContent, /终端/); assert.match(conversationGroup.textContent, /pnpm test --watch/); assert.match(conversationGroup.textContent, /运行中/);
  assert.match(panel.querySelector('.tvo-runningSummary').textContent, /1 个正在运行/);
  assert.match(panel.querySelector('.tvo-filter.is-active').textContent, /全部.*3/);

  await h.click(panel.querySelector('[data-filter="terminal"]')); await h.settle();
  groups = Array.from(document.querySelectorAll('.tvo-group')); assert.equal(groups.length, 1);
  assert.equal(document.querySelector('.tvo-previewTitle').textContent, 'pnpm test --watch');
  assert.match(document.querySelector('.tvo-previewNote').textContent, /dsh-tab-workspace.*最后活动 刚刚/, 'the default preview shows workspace and last activity like 10A');
  assert.match(document.querySelector('.tvo-term').textContent, /74 tests passed/);
  assert.equal(document.querySelector('.tvo-openBtn').textContent.includes('打开这个标签'), true);
  await setTerminal('pnpm test --watch', '', { type: 'output', data: '\u001b[32m75 tests passed\u001b[0m\nwatching for changes...' });
  assert.match(document.querySelector('.tvo-term').textContent, /75 tests passed/, 'incremental terminal output refreshes the cached preview');

  await h.click(document.querySelector('[data-filter="all"]')); await h.settle();
  const search = document.querySelector('.tvo-search'); search.focus();
  await setControlValue(h, search, 'watch');
  assert.match(document.querySelector('.tvo-resultSummary').textContent, /找到 1 个匹配 · 1 个上下文/);
  assert.equal(document.querySelector('.tvo-lead').textContent, '在全部上下文里找一个终端、浏览器或面板标签。');
  assert.equal(document.querySelector('.tvo-colHead').textContent.trim(), '搜索结果');
  assert.match(document.querySelector('.tvo-searchHint').textContent, /为什么只显示 1 项？/);
  assert.match(document.querySelector('.tvo-searchHint').textContent, /搜索会匹配完整的标签标题、类型和上下文/);
  assert.equal(document.querySelector('.tvo-openBtn').classList.contains('is-search'), true);
  groups = Array.from(document.querySelectorAll('.tvo-group')); assert.equal(groups.length, 1);
  assert.match(groups[0].querySelector('.tvo-groupCount').textContent, /1 个匹配/);
  assert.equal(document.querySelectorAll('.tvo-item').length, 1);
  assert.match(document.querySelector('.tvo-openBtn').textContent, /打开并切到上下文/);
  await setControlValue(h, search, '浏览器');
  assert.equal(document.querySelectorAll('.tvo-item').length, 1);
  assert.match(document.querySelector('.tvo-browserSnap').textContent, /未加载页面/);
  await setControlValue(h, search, 'zzzz-no-hit');
  assert.ok(document.querySelector('.tvo-empty'), 'empty result state is shown');
  assert.equal(document.querySelector('.tvo-openBtn'), null);
  await h.click(document.querySelector('.tvo-clear')); await h.settle();
  await h.key(document.querySelector('.tvo-search'), 'Escape'); await h.settle();
  assert.equal(document.querySelector('.tvo-panel'), null, 'Escape closes the overview');
  assert.equal(dom.window.localStorage.getItem(STORAGE_KEY), storedBefore, 'opening, searching and closing the overview writes nothing');
  assert.deepEqual(runtime.getSnapshot().children, before.children); assert.equal(runtime.getSnapshot().activeContextKey, before.activeContextKey);

  await h.run(function () { runtime.openOverview(); }); await h.settle();
  await h.click(document.querySelector('[data-filter="terminal"]')); await h.settle();
  const saved = JSON.parse(dom.window.localStorage.getItem(STORAGE_KEY));
  await h.key(document.querySelector('.tvo-search'), 'Enter'); await h.settle();
  assert.equal(document.querySelector('.tvo-panel'), null, 'Enter closes the overview after a successful jump');
  assert.equal(runtime.getSnapshot().activeContextKey, 'conversation:session-main');
  assert.equal(runtime.getSnapshot().active, 'tabw:terminal:1', 'the selected tag is restored in its own context');
  const afterJump = JSON.parse(dom.window.localStorage.getItem(STORAGE_KEY));
  assert.deepEqual(afterJump.contexts['panel:plugins'], saved.contexts['panel:plugins'], 'other contexts (including active tab and order) are untouched');
  assert.equal(afterJump.contexts['conversation:session-main'], saved.contexts['conversation:session-main'], 'the native-only context has no persisted panel order to rewrite');
  await h.run(function () { runtime.openOverview(); }); await h.settle();
  const close = document.querySelector('.tvo-panel .tvo-close'); assert.ok(close, 'the R1 close × button replaces the old Esc pill');
  assert.equal(close.textContent.trim(), '×');
  await h.click(close); await h.settle();
  assert.equal(document.querySelector('.tvo-panel'), null, 'clicking close × dismisses the overview');
});

test('handoff source bar opens the editable return dialog and confirmation switches to the original session', async (t) => {
  const h = await createHarness();
  const list = h.ctx.sessions.list.getSnapshot();
  list.byId['session-main'].displayTitle = '回传摘要与 PR 验证';
  list.byId['session-second'].displayTitle = '交接评审：回传闭环';
  let handoff = { id: 'h1', sourceSessionId: 'session-second', targetSessionId: 'session-main', mode: 'full', createdAt: 1735000000000, returnId: null };
  let returned = null; const actions = [];
  const fetchStub = async function (url, init) {
    if (url.includes('handoff-ledger')) return jsonReply({ ok: true, handoffs: [handoff], returns: returned ? [returned] : [] });
    if (url.includes('handoff-return') && !url.includes('handoff-return-action')) {
      const body = JSON.parse(init.body); actions.push(body);
      returned = { id: 'r1', handoffId: 'h1', fromSessionId: 'session-main', toSessionId: 'session-second', summary: body.summary, attachments: body.attachments, createdAt: 1735000001000, status: 'delivered', messageId: 'm1', seq: 3 };
      handoff = { ...handoff, returnId: 'r1' };
      return jsonReply({ ok: true, alreadyReturned: false, return: returned, handoff: handoff });
    }
    return undefined;
  };
  const app = await mountMergedHandoff(h, { fetch: fetchStub });
  t.after(async () => { await app.unmount(); await h.dispose(); });
  await h.settle(20);
  const bar = document.querySelector('.ahb-sourcebar'); assert.ok(bar, 'persistent source bar renders in the recipient session');
  assert.equal(document.querySelector('header[data-window-drag]').getAttribute('data-dsh-tabw-sourcebar'), 'true');
  assert.match(bar.textContent, /接手自/); assert.match(bar.textContent, /交接评审：回传闭环/); assert.match(bar.textContent, /完整记录/);
  const returnButton = bar.querySelector('.ahb-returnBtn'); assert.equal(returnButton.disabled, false); assert.match(returnButton.textContent, /回传结果/);
  await h.click(bar.querySelector('.ahb-briefToggle')); await h.settle();
  assert.match(document.querySelector('.ahb-briefPop').textContent, /交接简报/); assert.match(document.querySelector('.ahb-briefPop').textContent, /已完整读取原会话记录/);
  await h.click(document.querySelector('.ahb-briefToggle')); await h.settle(); assert.equal(document.querySelector('.ahb-briefPop'), null);

  await h.click(returnButton); await h.settle();
  let dialog = document.querySelector('.ahb-returnDialog'); assert.ok(dialog, 'return dialog opens');
  const textarea = dialog.querySelector('#ahb-return-summary');
  assert.equal(textarea.value, 'LATEST_REPORT_ONLY', 'draft comes from the recipient latest report');
  assert.match(dialog.textContent, /把结果带回原会话/); assert.match(dialog.textContent, /交接评审：回传闭环/); assert.match(dialog.textContent, /只追加 · 保留上下文/);
  assert.equal(dialog.querySelector('[data-attachment="keyResults"]').getAttribute('aria-checked'), 'true');
  assert.equal(dialog.querySelector('[data-attachment="filesAndCommits"]').getAttribute('aria-checked'), 'true');
  assert.equal(dialog.querySelector('[data-attachment="fullRecord"]').getAttribute('aria-checked'), 'false');
  assert.equal(document.getElementById('frame').hasAttribute('inert'), true, 'the page behind the modal is inert');
  const confirmButton = dialog.querySelector('.ahb-btn--blue');
  await h.run(function () { confirmButton.focus(); });
  await h.key(confirmButton, 'Tab');
  assert.equal(document.activeElement, dialog.querySelector('.ahb-returnClose'), 'Tab is trapped inside the return dialog');
  const edited = '已完成交接续做，结果如下：\n\n- 合并后的交接已验证通过\n- 自动化测试 74 / 74 通过\n- 可以继续下一步';
  await setControlValue(h, textarea, edited);
  await h.click(dialog.querySelector('[data-attachment="fullRecord"]'));
  assert.equal(dialog.querySelector('[data-attachment="fullRecord"]').getAttribute('aria-checked'), 'true');
  assert.equal(h.openSessionCalls.length, 0, 'opening the dialog does not navigate');
  await h.click(dialog.querySelector('.ahb-btn--blue')); await h.settle(30);
  assert.equal(actions.length, 1, 'confirm sends exactly one delivery request');
  assert.equal(actions[0].handoffId, 'h1'); assert.equal(actions[0].summary, edited); assert.deepEqual(actions[0].attachments, { keyResults: true, filesAndCommits: true, fullRecord: true });
  assert.equal(document.querySelector('.ahb-returnDialog'), null, 'dialog closes after delivery');
  assert.equal(document.getElementById('frame').hasAttribute('inert'), false, 'background is interactive again after closing');
  assert.deepEqual(h.openSessionCalls, ['session-second'], 'confirmation opens the original session');
  assert.equal(returnButton.disabled, true, 'the delivered link cannot be returned a second time');
  assert.match(returnButton.textContent, /已回传/);
});

function returnRecordFixture(overrides = {}) {
  return {
    returnId: 'r1', handoffId: 'h1', fromSessionId: 'session-handoff-up', fromTitle: '回传摘要与 PR 验证',
    toSessionId: 'session-second', toTitle: '交接评审：回传闭环',
    summary: '已完成交接续做，结果如下：\n\n- 合并后的最新状态已验证通过\n- 自动化测试 74 / 74 通过',
    attachments: { keyResults: true, filesAndCommits: true, fullRecord: false, repo: { cwd: '/work', head: 'ca3afb4', changes: [{ status: 'M', path: 'src/a.js' }] } },
    createdAt: 1735000000000, deliveredAt: 1735000000000, seq: 7, time: 1735000000000,
    ...overrides,
    id: overrides.id || overrides.returnId || 'r1',
  };
}

async function mountReturnCard(h, record) {
  const calls = { reads: 0, retain: [], prompts: [], releases: 0, actions: [] };
  let status = 'delivered';
  let handoff = { id: record.handoffId, sourceSessionId: record.toSessionId, targetSessionId: record.fromSessionId, mode: 'latest', createdAt: 1, returnId: record.returnId };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async function (url, init) {
    const target = String(url);
    if (target.includes('handoff-ledger')) { calls.reads += 1; return jsonReply({ ok: true, handoffs: [handoff], returns: [{ ...record, status: status }] }); }
    if (target.includes('handoff-return-action')) {
      const body = JSON.parse(init.body); calls.actions.push(body);
      status = body.action === 'keep' ? 'kept' : 'continued';
      return jsonReply({ ok: true, return: { ...record, status: status } });
    }
    throw new Error('unexpected fetch ' + target);
  };
  h.ctx.sessions.retain = function (id, opts) {
    calls.retain.push({ id, opts });
    return {
      ready: Promise.resolve({ session: { prompt: async function (content, mode) { calls.prompts.push({ content, mode }); return { ok: true }; } } }),
      release: function () { calls.releases += 1; },
    };
  };
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  const registration = h.registrations['conversation.chat.node']; assert.ok(registration, 'conversation.chat.node registration exists');
  await act(async function () {
    root.render(React.createElement(registration.component, { node: { data: record, kind: 'handoff-return', key: 'return:' + record.returnId, id: record.returnId }, t: handoffT }));
    await tick(5);
  });
  await h.settle(15);
  let unmounted = false;
  return { calls, root, container, unmount: async function () { if (unmounted) return; unmounted = true; await act(async function () { root.unmount(); }); container.remove(); globalThis.fetch = originalFetch; } };
}

test('delivered return card keeps the original agent idle until the person explicitly continues it', async (t) => {
  const h = await createHarness(); const app = await mountReturnCard(h, returnRecordFixture());
  t.after(async () => { await app.unmount(); await h.dispose(); });
  const node = document.querySelector('.ahb-returnNode'); assert.ok(node);
  assert.equal(node.getAttribute('data-return-status'), 'delivered');
  assert.equal(app.calls.reads >= 1, true); assert.equal(app.calls.retain.length, 0, 'delivery alone never retains or resumes the original agent'); assert.equal(app.calls.prompts.length, 0);
  assert.equal(node.querySelector('.ahb-returnPill').textContent, '回传结果');
  assert.match(node.querySelector('.ahb-returnParaLead').textContent, /已完成交接续做，结果如下/);
  assert.equal(node.querySelectorAll('.ahb-returnBullet').length, 2);
  assert.match(node.querySelector('.ahb-returnMeta').textContent, /附带：关键验证结果、文件与提交 ca3afb4/);
  assert.match(node.querySelector('.ahb-returnMeta').textContent, /摘要可在原会话中继续引用/);
  assert.equal(node.querySelector('.ahb-returnActionsTitle').textContent, '回传摘要已送达');
  assert.match(node.querySelector('.ahb-returnActionsLead').textContent, /原智能体不会自动继续/);
  const buttons = Array.from(node.querySelectorAll('.ahb-returnActionsButtons button')); assert.deepEqual(buttons.map(b => b.textContent.replace(/\s+/g, ' ').trim()), ['仅保留', '让原智能体继续']);

  await h.click(node.querySelector('.ahb-btn--continue')); await h.settle(25);
  assert.equal(app.calls.retain.length, 1, 'continue retains the original session once');
  assert.equal(app.calls.retain[0].id, 'session-second'); assert.deepEqual(app.calls.retain[0].opts, { source: 'controllerOperation', connection: true });
  assert.equal(app.calls.prompts.length, 1); assert.equal(app.calls.prompts[0].mode, 'queue');
  const sent = app.calls.prompts[0].content[0].text;
  assert.match(sent, /我已查看接手会话「回传摘要与 PR 验证」的回传摘要/); assert.match(sent, /继续推进原任务/);
  assert.equal(app.calls.releases, 1);
  assert.deepEqual(app.calls.actions, [{ returnId: 'r1', action: 'continue' }]);
  assert.equal(document.querySelector('.ahb-returnNode').getAttribute('data-return-status'), 'continued');
  assert.equal(document.querySelector('.ahb-returnActions'), null);
  assert.match(document.querySelector('.ahb-returnSettled').textContent, /已让原智能体继续/);
});

test('keeping a returned summary hides the prompt strip and never starts the original agent', async (t) => {
  const h = await createHarness(); const app = await mountReturnCard(h, returnRecordFixture({ returnId: 'r2' }));
  t.after(async () => { await app.unmount(); await h.dispose(); });
  const keep = document.querySelector('.ahb-returnActions .ahb-btn--ghost'); assert.ok(keep);
  await h.click(keep); await h.settle(25);
  assert.deepEqual(app.calls.actions, [{ returnId: 'r2', action: 'keep' }]);
  assert.equal(app.calls.retain.length, 0); assert.equal(app.calls.prompts.length, 0);
  assert.equal(document.querySelector('.ahb-returnNode').getAttribute('data-return-status'), 'kept');
  assert.equal(document.querySelector('.ahb-returnActions'), null);
  assert.match(document.querySelector('.ahb-returnSettled').textContent, /已保留 · 原智能体未启动/);
  assert.ok(document.querySelector('.ahb-returnCard'), 'the delivered summary itself stays in the transcript');
  const continueAfterKeep = document.querySelector('.ahb-returnSettledRow .ahb-btn--continue');
  assert.ok(continueAfterKeep, 'keeping is not a dead end: the person can still explicitly continue');
  await h.click(continueAfterKeep); await h.settle(25);
  assert.equal(app.calls.prompts.length, 1, 'continue after keep sends one follow-up only when clicked');
  assert.equal(app.calls.retain.length, 1);
  assert.deepEqual(app.calls.actions, [{ returnId: 'r2', action: 'keep' }, { returnId: 'r2', action: 'continue' }]);
  assert.equal(document.querySelector('.ahb-returnNode').getAttribute('data-return-status'), 'continued');
  assert.equal(document.querySelector('.ahb-returnSettledRow .ahb-btn--continue'), null);
});
