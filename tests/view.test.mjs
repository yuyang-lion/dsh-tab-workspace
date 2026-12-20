/**
 * Browser-level view tests: run the real built client bundle with React 18 in
 * jsdom, a fake DSH context, real DOM events and the real localStorage.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://127.0.0.1:56147/',
  pretendToBeVisual: true
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true, writable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;
globalThis.Event = dom.window.Event;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = React;
const { zh, en } = await import('../src/i18n.js');
const { STORAGE_KEY, CONVERSATION } = await import('../src/state.js');
const bundleSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const BT = String.fromCharCode(96);

function loadBundle() {
  let definition = null;
  dom.window.__ModuleLoader__ = { load(value) { definition = value; } };
  try {
    new Function('window', bundleSource)(dom.window);
  } finally {
    delete dom.window.__ModuleLoader__;
  }
  return definition;
}

const PLUGIN_ICON = function PluginIcon(props) {
  return React.createElement('svg', { 'data-test-icon': 'plugins', width: props.size });
};
const TASK_ICON = function TaskIcon(props) {
  return React.createElement('svg', { 'data-test-icon': 'tasks', width: props.size });
};

const DEFAULT_MAIN = ['plugins', 'tasks', 'figma'];
const DEFAULT_SIDEBAR = [
  { options: { id: 'plugins', label: '插件', order: 2 }, component: PLUGIN_ICON },
  { options: { id: 'tasks', label: () => '自动化任务', order: 1 }, component: TASK_ICON },
  { options: { id: 'figma', label: 'Figma', order: 3 }, component: null }
];

function event(windowRef, type, init) {
  return new windowRef.MouseEvent(type, { bubbles: true, cancelable: true, ...init });
}

function assertFocus(target, message) {
  assert.equal(document.activeElement === target, true, message || 'expected element should own focus');
}

function makeNativeHarness(options = {}) {
  let kinds = (options.nativeKinds ?? ['terminal', 'browser']).slice();
  let catalog = options.shortcutCatalog ?? [
    { id: 'terminal.new', keys: ['⌃', String.fromCharCode(96)], aria: 'Control+Backquote' },
    { id: 'browser.new', keys: ['⌘', 'T'], aria: 'Meta+T' }
  ];
  const registryListeners = new Set();
  const catalogListeners = new Set();
  const openCalls = [];
  const shellsCalls = [];
  const shellSelections = [];
  const terminalViews = [];
  const terminalCloses = [];
  const browserInjectCalls = [];
  const browserMounts = [];
  const retainCalls = [];
  let nextTerminalId = 0;
  let shellLoader = options.launchShells;
  let shellRequests = 0;
  let mountedId = options.mounted === undefined ? 'session-main' : options.mounted;
  const target = options.target === undefined
    ? { sessionId: 'session-main', paneId: 'pane-main', host: 'dock', tabId: 'guide-1', occurrence: {}, navigationRevision: 0 }
    : options.target;
  const sidebarRight = {
    mounted: { getSnapshot() { return mountedId; } },
    commandTarget() { return mountedId === 'session-main' ? target : undefined; },
    openTabFromTarget(kind, captured) { openCalls.push({ method: 'openTabFromTarget', kind, target: captured }); },
    openTabIn(sessionId, kind, openOptions) { openCalls.push({ method: 'openTabIn', sessionId, kind, options: openOptions }); },
    openTab(kind, openOptions) { openCalls.push({ method: 'openTab', kind, options: openOptions }); },
    openTabs: { getSnapshot() { return options.openTabs ?? [{ sessionId: 'session-main', tabId: 'guide-1', kind: 'guide', contentId: 'guide' }]; } }
  };
  const sidebarRightTabs = {
    get(kind) {
      if (!kinds.includes(kind)) return undefined;
      return { kind, guide: options.guides && options.guides[kind] ? options.guides[kind] : [{ id: 'new' }] };
    },
    subscribe(listener) { registryListeners.add(listener); return function () { registryListeners.delete(listener); }; }
  };
  const shortcuts = {
    catalog: {
      getSnapshot() { return catalog; },
      subscribe(listener) { catalogListeners.add(listener); return function () { catalogListeners.delete(listener); }; }
    }
  };
  const browserInjected = {
    keyedHooks: { browserState() { return undefined; } },
    mount(request) { browserMounts.push(request); return function () {}; },
    loadUrl() {}, restore() {}, goBack() {}, goForward() {}, reload() {}, setSandbox() {}, dispose() { return Promise.resolve(); }, rebind() {}
  };
  const terminalBodyEntry = {
    options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal' }, locale: 'sidebarTerminal',
    component: function FakeTerminalBody(props) { return React.createElement('div', { 'data-fake-native-body': 'terminal', 'data-has-hooks': String(typeof props.useTerminal === 'function' && typeof props.useTheme === 'function' && typeof props.view === 'function') }); }
  };
  const browserBodyEntry = {
    options: { key: '@deepseek-ai/dsh-client-ui-sidebar-browser' }, locale: 'sidebarBrowser', store: {},
    inject(sessionId, actions) { browserInjectCalls.push({ sessionId, actions }); return browserInjected; },
    component: function FakeBrowserBody(props) { return React.createElement('div', { 'data-fake-native-body': 'browser', 'data-has-hooks': String(typeof props.useBrowserState === 'function' && typeof props.useStore === 'function' && typeof props.mount === 'function') }); }
  };
  const webTerminals = {
    launchShells(sessionId, signal) {
      shellsCalls.push({ kind: 'launchShells', sessionId, signal });
      shellRequests += 1;
      if (typeof shellLoader === 'function') return shellLoader(sessionId, signal, shellRequests);
      return Promise.resolve({
        shells: options.shells ?? [{ name: 'zsh', path: '/bin/zsh' }, { name: 'bash', path: '/bin/bash' }],
        selectedShell: options.selectedShell ?? '/bin/zsh'
      });
    },
    selectShell(path) { shellSelections.push(path); shellsCalls.push({ kind: 'selectShell', path }); },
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
    retainTabs(tabs) { retainCalls.push(Array.isArray(tabs) ? tabs.map(function (tab) { return { sessionId: tab.sessionId, tabId: tab.tabId, contentId: tab.contentId, kind: tab.kind }; }) : tabs); }
  };
  return {
    services: { sidebarRight, sidebarRightTabs, shortcuts, webTerminals },
    bodyEntries: [terminalBodyEntry, browserBodyEntry],
    openCalls, shellsCalls, shellSelections, terminalViews, terminalCloses, browserInjectCalls, browserMounts, retainCalls,
    setKinds(next) { kinds = next.slice(); for (const listener of Array.from(registryListeners)) listener(); },
    setCatalog(next) { catalog = next.slice(); for (const listener of Array.from(catalogListeners)) listener(); },
    setShellLoader(next) { shellLoader = next; },
    setMounted(next) { mountedId = next; },
    listenerCounts() { return [registryListeners.size, catalogListeners.size]; },
    get shellRequests() { return shellRequests; }
  };
}

async function createHarness(options = {}) {
  const { preserveStorage = false, active = null, main = DEFAULT_MAIN, sidebar = DEFAULT_SIDEBAR, initialRunning = false, initialChildRunning = null } = options;
  document.body.innerHTML = [
    '<div id="frame">',
    '  <div id="center"><div data-global-panel></div></div>',
    '  <div data-shell-overlay><div id="root"></div></div>',
    '</div>'
  ].join('');
  if (!preserveStorage) dom.window.localStorage.clear();

  let activePanelId = active;
  const layoutListeners = new Set();
  const mainListeners = new Set();
  const sidebarListeners = new Set();
  let dynamicMain = [];
  function emitMain() { for (const listener of Array.from(mainListeners)) listener(); }
  const selectCalls = [];
  const effects = [];
  let registered = null;
  let unregister = null;

  let activityMain = initialRunning === true;
  let activityChild = initialChildRunning;
  const sessionListListeners = new Set();
  const sessionStatusListeners = new Set();
  function buildSessionList() {
    const byId = { 'session-main': { id: 'session-main', running: activityMain, retainedBy: { mainView: 1 } } };
    const projectionsBySession = {};
    if (activityChild !== null) {
      byId['session-main:child'] = { id: 'session-main:child', running: activityChild, retainedBy: {} };
      projectionsBySession['session-main'] = { values: { subagentCatalog: [{ id: 'session-main:child' }] } };
    }
    return { ids: ['session-main'], byId, projectionsBySession };
  }
  function buildSessionStatuses() {
    const statuses = new Map([['session-main', {
      running: activityMain, pendingInteraction: undefined, completionUnread: false, completionFailed: false
    }]]);
    if (activityChild !== null) {
      statuses.set('session-main:child', {
        running: activityChild, pendingInteraction: undefined, completionUnread: false, completionFailed: false
      });
    }
    return statuses;
  }
  let activityList = buildSessionList();
  let activityStatuses = buildSessionStatuses();
  const sessionsService = {
    list: {
      getSnapshot() { return activityList; },
      subscribe(listener) { sessionListListeners.add(listener); return function () { sessionListListeners.delete(listener); }; }
    }
  };
  const sessionStatusService = {
    getSnapshot() { return activityStatuses; },
    subscribe(listener) { sessionStatusListeners.add(listener); return function () { sessionStatusListeners.delete(listener); }; }
  };

  const ctx = {
    get(name) {
      if (name === 'sessions') return sessionsService;
      if (name === 'uiSession.sessionStatus') return sessionStatusService;
      return undefined;
    },
    sessions: sessionsService,
    uiSession: { sessionStatus: sessionStatusService },
    effect(callback) {
      const off = callback();
      if (typeof off === 'function') effects.push(off);
    },
    locale: {
      register() { return function () {}; },
      subscribe() { return function () {}; },
      bind() { return function (key) { return zh[key] || en[key] || key; }; }
    },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'shell.overlay');
        unregister = callback();
      },
      register(entryOptions, component) {
        if (entryOptions && entryOptions.name === 'main') {
          const entry = { options: entryOptions, component: component };
          dynamicMain.push(entry);
          emitMain();
          return function () {
            dynamicMain = dynamicMain.filter(function (item) { return item !== entry; });
            emitMain();
          };
        }
        registered = { options: entryOptions, component };
        return function () { if (registered && registered.options === entryOptions) registered = null; };
      },
      subscribe(key, listener) {
        const set = key === 'main' ? mainListeners : key === 'sidebar.panellist' ? sidebarListeners : null;
        if (set) set.add(listener);
        return function () { if (set) set.delete(listener); };
      },
      entriesOfSlot(key) {
        if (key === 'main') return main.map(function (id) { return { options: { key: id } }; }).concat(dynamicMain);
        if (key === 'sidebar.panellist') return sidebar;
        if (key === 'sidebar.right.pane.tab' && nativeHarness) return nativeHarness.bodyEntries;
        return [];
      }
    },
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
    }
  };

  const nativeHarness = options.native ? makeNativeHarness(options) : null;
  if (nativeHarness) {
    Object.assign(ctx, nativeHarness.services);
    const getService = ctx.get;
    ctx.get = function (name) {
      if (Object.prototype.hasOwnProperty.call(nativeHarness.services, name)) return nativeHarness.services[name];
      return getService(name);
    };
    if (options.syncNativeMounted !== false) {
      const selectPanel = ctx.layout.selectPanel;
      ctx.layout.selectPanel = function (id) {
        selectPanel(id);
        nativeHarness.setMounted(id === null || id === undefined ? 'session-main' : null);
      };
    }
  }

  const plugin = loadBundle().factory(function (id) {
    if (id === 'react') return React;
    throw new Error('unexpected external import: ' + id);
  });
  plugin.apply(ctx);
  assert.ok(registered, 'overlay entry registered');
  const runtime = registered.options.inject().tabWorkspaceRuntime;
  const root = createRoot(document.getElementById('root'));
  await act(async function () {
    root.render(React.createElement(registered.component, {
      tabWorkspaceRuntime: runtime,
      t: function (key) { return zh[key] || en[key] || key; }
    }));
  });

  const harness = {
    ctx, runtime, root, selectCalls, native: nativeHarness,
    get mainRegistrations() { return dynamicMain; },
    get container() { return document.getElementById('root'); },
    wrappers() { return Array.from(document.querySelectorAll('.dsh-tabw-tab')); },
    tabButtons() { return Array.from(document.querySelectorAll('[role="tab"]')); },
    labels() { return Array.from(document.querySelectorAll('.dsh-tabw-tab .dsh-tabw-label')).map(function (el) { return el.textContent; }); },
    activeLabel() {
      const active = document.querySelector('.dsh-tabw-tab[data-active="true"] .dsh-tabw-label');
      return active ? active.textContent : null;
    },
    stored() { return JSON.parse(dom.window.localStorage.getItem(STORAGE_KEY)); },
    async run(callback) { await act(async function () { callback(); await Promise.resolve(); }); },
    async settle() { await act(async function () { await Promise.resolve(); await Promise.resolve(); }); },
    async fire(target, type, init) {
      await harness.run(function () { target.dispatchEvent(event(dom.window, type, init)); });
    },
    async click(target) { await harness.fire(target, 'click', { button: 0 }); },
    async key(target, key, init = {}) {
      await harness.run(function () {
        target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
      });
    },
    async selectPanel(id) {
      await harness.run(function () { ctx.layout.selectPanel(id); });
    },
    async setActivity(next) {
      await act(async function () {
        if (Object.prototype.hasOwnProperty.call(next, 'main')) activityMain = next.main === true;
        if (Object.prototype.hasOwnProperty.call(next, 'child')) activityChild = next.child === null || next.child === undefined ? null : next.child === true;
        activityList = buildSessionList();
        activityStatuses = buildSessionStatuses();
        for (const listener of Array.from(sessionListListeners)) listener();
        for (const listener of Array.from(sessionStatusListeners)) listener();
        await Promise.resolve();
      });
    },
    activityListenerCounts() { return [sessionListListeners.size, sessionStatusListeners.size]; },
    async dispose() {
      await act(async function () { root.unmount(); });
      for (const off of effects.reverse()) { try { off(); } catch (error) {} }
      if (typeof unregister === 'function') unregister();
    }
  };
  return harness;
}

test('UI — renders the pinned Chat tab and reserves layout space until unmount', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  assert.deepEqual(h.labels(), ['对话']);
  assert.equal(h.tabButtons().length, 1);
  assert.equal(h.tabButtons()[0].getAttribute('aria-selected'), 'true');
  assert.equal(h.container.querySelector('.dsh-tabw-close'), null, 'pinned Chat has no close button');
  assert.equal(h.container.querySelector('[role="tablist"]').getAttribute('aria-label'), '内容区标签页');
  const center = document.getElementById('center');
  assert.equal(center.getAttribute('data-dsh-tabw-center'), 'true');
  assert.equal(h.container.querySelector('.dsh-tabw-bar').getAttribute('data-placed'), 'true');
  await h.dispose();
  assert.equal(center.hasAttribute('data-dsh-tabw-center'), false, 'padding marker removed on unmount');
});

test('UI — + picker lists sidebar order, opens a panel, marks it open, and Escape restores focus', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  const add = h.container.querySelector('.dsh-tabw-add');
  await h.click(add);
  let rows = Array.from(h.container.querySelectorAll('.dsh-tabw-menuItem'));
  assert.deepEqual(rows.map(function (row) { return row.querySelector('.dsh-tabw-menuLabel').textContent; }), ['自动化任务', '插件', 'Figma']);
  assertFocus(rows[0], 'first picker row receives focus');
  assert.equal(rows.some(function (row) { return row.textContent.includes('已打开'); }), false);
  await h.key(rows[0], 'ArrowDown');
  assertFocus(rows[1]);
  await h.click(rows[1]);
  assert.deepEqual(h.labels(), ['对话', '插件']);
  assert.equal(h.activeLabel(), '插件');
  assert.equal(h.container.querySelector('[aria-selected="true"]').textContent, '插件');
  assert.equal(h.container.querySelector('[data-test-icon="plugins"]') !== null, true, 'original panel icon rendered');
  assert.deepEqual(h.stored(), { tabs: [CONVERSATION, 'plugins'], active: 'plugins' });
  await h.click(add);
  rows = Array.from(h.container.querySelectorAll('.dsh-tabw-menuItem'));
  assert.equal(rows.find(function (row) { return row.textContent.includes('插件'); }).textContent.includes('已打开'), true);
  await h.key(rows[0], 'Escape');
  assert.equal(h.container.querySelector('.dsh-tabw-picker'), null);
  assertFocus(add, 'Escape returns focus to +');
});

test('UI — arrow/Home/End navigation activates tabs and Delete hands focus to the neighbour', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  await h.selectPanel('plugins');
  await h.selectPanel('tasks');
  await h.selectPanel('figma');
  assert.deepEqual(h.labels(), ['对话', '插件', '自动化任务', 'Figma']);
  let buttons = h.tabButtons();
  buttons[3].focus();
  await h.key(buttons[3], 'ArrowRight');
  assert.equal(h.activeLabel(), '对话');
  assert.equal(document.activeElement.textContent, '对话');
  await h.key(document.activeElement, 'End');
  assert.equal(h.activeLabel(), 'Figma');
  assert.equal(document.activeElement.textContent, 'Figma');
  await h.key(document.activeElement, 'ArrowLeft');
  assert.equal(h.activeLabel(), '自动化任务');
  await h.key(document.activeElement, 'Delete');
  assert.deepEqual(h.labels(), ['对话', '插件', 'Figma']);
  assert.equal(h.activeLabel(), 'Figma');
  assertFocus(h.tabButtons()[2], 'focus follows the newly active neighbour');
  await h.key(document.activeElement, 'Delete');
  assert.equal(h.activeLabel(), '插件');
  assert.equal(document.activeElement.textContent, '插件');
  buttons = h.tabButtons();
  buttons[1].focus();
  await h.fire(buttons[1], 'auxclick', { button: 1 });
  assert.deepEqual(h.labels(), ['对话']);
  assert.equal(h.activeLabel(), '对话');
  assertFocus(h.tabButtons()[0], 'middle-click close focuses the new active tab');
});

test('UI — the × close button hands focus to the new active tab', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  await h.selectPanel('plugins');
  await h.selectPanel('tasks');
  await h.selectPanel('figma');
  let closeButtons = Array.from(h.container.querySelectorAll('.dsh-tabw-close'));
  assert.equal(closeButtons.length, 3);
  closeButtons[2].focus();
  await h.click(closeButtons[2]);
  assert.deepEqual(h.labels(), ['对话', '插件', '自动化任务']);
  assert.equal(h.activeLabel(), '自动化任务');
  assertFocus(h.tabButtons()[2], 'closing the active last tab focuses its left neighbour');
  closeButtons = Array.from(h.container.querySelectorAll('.dsh-tabw-close'));
  await h.click(closeButtons[0]);
  assert.deepEqual(h.labels(), ['对话', '自动化任务']);
  assert.equal(h.activeLabel(), '自动化任务', 'closing an inactive tab keeps selection');
  assertFocus(h.tabButtons()[1]);
});

test('UI — context menu exposes only applicable actions, closes on Escape, and returns focus', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  await h.selectPanel('plugins');
  await h.selectPanel('tasks');
  const plugins = h.wrappers()[1];
  const pluginTab = plugins.querySelector('[role="tab"]');
  pluginTab.focus();
  await h.fire(plugins, 'contextmenu', { button: 2, clientX: 300, clientY: 20 });
  let menu = h.container.querySelector('.dsh-tabw-contextMenu');
  assert.ok(menu);
  assert.deepEqual(Array.from(menu.querySelectorAll('[data-dsh-tabw-action]')).map(function (el) { return el.dataset.dshTabwAction; }), ['close', 'closeOthers', 'closeRight']);
  assertFocus(menu.querySelector('.dsh-tabw-contextItem'));
  await h.key(document.activeElement, 'Escape');
  assert.equal(h.container.querySelector('.dsh-tabw-contextMenu'), null);
  assertFocus(pluginTab, 'Escape restores focus to the invoking tab');
  await h.fire(plugins, 'contextmenu', { button: 2, clientX: 300, clientY: 20 });
  const close = h.container.querySelector('[data-dsh-tabw-action="close"]');
  await h.click(close);
  assert.deepEqual(h.labels(), ['对话', '自动化任务']);
  assertFocus(h.tabButtons()[1], 'menu action focuses the current active tab');
});

test('UI — keyboard-invoked context menu opens beside its tab rather than the viewport corner', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  await h.selectPanel('plugins');
  const wrapper = h.wrappers()[1];
  wrapper.getBoundingClientRect = function () {
    return { x: 140, y: 12, left: 140, top: 12, width: 110, height: 31, right: 250, bottom: 43, toJSON() {} };
  };
  wrapper.querySelector('[role="tab"]').focus();
  await h.fire(wrapper, 'contextmenu', { button: 0, clientX: 0, clientY: 0 });
  const menu = h.container.querySelector('.dsh-tabw-contextMenu');
  assert.ok(menu);
  assert.notEqual(menu.style.left, '8px', 'not clamped to the top-left fallback');
  assert.notEqual(menu.style.top, '8px');
  assert.equal(parseInt(menu.style.left, 10) >= 140 && parseInt(menu.style.left, 10) <= 250, true);
  assert.equal(parseInt(menu.style.top, 10) >= 12 && parseInt(menu.style.top, 10) <= 51, true);
});

test('UI — drag reorder persists order while Chat stays pinned and active selection is unchanged', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  await h.selectPanel('plugins');
  await h.selectPanel('tasks');
  await h.selectPanel('figma');
  const dataTransfer = {
    effectAllowed: '', dropEffect: '', store: {},
    setData(key, value) { this.store[key] = value; },
    getData(key) { return this.store[key] || ''; }
  };
  for (const wrapper of h.wrappers()) {
    wrapper.getBoundingClientRect = function () { return { x: 0, y: 0, left: 0, top: 0, width: 100, height: 31, right: 100, bottom: 31, toJSON() {} }; };
  }
  let source = h.wrappers()[3];
  await h.run(function () {
    const ev = event(dom.window, 'dragstart', { button: 0, clientX: 10 });
    Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer });
    source.dispatchEvent(ev);
  });
  assert.equal(h.wrappers()[3].getAttribute('data-dragging'), 'true');
  let target = h.wrappers()[1];
  await h.run(function () {
    const ev = event(dom.window, 'dragover', { button: 0, clientX: 25 });
    Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer });
    target.dispatchEvent(ev);
  });
  target = h.wrappers()[1];
  assert.equal(target.getAttribute('data-drop'), 'before');
  await h.run(function () {
    const ev = event(dom.window, 'drop', { button: 0, clientX: 25 });
    Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer });
    target.dispatchEvent(ev);
  });
  assert.deepEqual(h.labels(), ['对话', 'Figma', '插件', '自动化任务']);
  assert.equal(h.labels()[0], '对话', 'Chat stays pinned first');
  assert.equal(h.activeLabel(), 'Figma', 'active tab is unchanged by reorder');
  assert.deepEqual(h.stored(), { tabs: [CONVERSATION, 'figma', 'plugins', 'tasks'], active: 'figma' });
  assert.equal(h.container.querySelector('[data-dragging="true"]'), null);
  assert.equal(h.container.querySelector('[data-drop]'), null);
});

test('UI — Chat shows an animated running indicator only while the current session is running', async function (t) {
  const h = await createHarness();
  t.after(function () { return h.dispose(); });
  const chatWrapper = function () { return h.wrappers()[0]; };
  const chatButton = function () { return chatWrapper().querySelector('[role="tab"]'); };
  assert.equal(h.container.querySelector('.dsh-tabw-spinner'), null);
  assert.equal(chatWrapper().hasAttribute('data-running'), false);
  assert.equal(chatButton().hasAttribute('aria-busy'), false);
  assert.equal(chatButton().title, '对话');
  const idleRevision = h.runtime.getSnapshot().revision;
  await h.setActivity({ main: true });
  assert.equal(h.runtime.getSnapshot().revision > idleRevision, true, 'activity change rerenders subscribers');
  assert.equal(chatWrapper().getAttribute('data-running'), 'true');
  const spinner = chatWrapper().querySelector('.dsh-tabw-spinner');
  assert.ok(spinner, 'running icon is rendered in Chat leading-icon slot');
  assert.equal(spinner.querySelectorAll('circle').length, 1);
  assert.equal(spinner.querySelectorAll('path').length, 1);
  assert.equal(chatButton().getAttribute('aria-busy'), 'true');
  assert.equal(chatButton().title, '对话 · 进行中');
  assert.equal(chatWrapper().querySelector('.dsh-tabw-sr').textContent, '进行中');
  const css = h.container.querySelector('style').textContent;
  assert.equal(css.includes('@keyframes dsh-tabw-spin'), true);
  assert.match(css, /\.dsh-tabw-spinner\s*\{[^}]*animation:\s*dsh-tabw-spin\s+0\.85s\s+linear\s+infinite/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.dsh-tabw-spinner\s*\{\s*animation:\s*none/);
  await h.selectPanel('plugins');
  assert.equal(h.activeLabel(), '插件');
  assert.equal(chatWrapper().getAttribute('data-running'), 'true', 'inactive Chat keeps showing background work');
  assert.equal(h.container.querySelectorAll('.dsh-tabw-spinner').length, 1, 'only the running Chat tab shows a spinner');
  assert.equal(h.wrappers()[1].hasAttribute('data-running'), false);
  await h.setActivity({ main: false });
  assert.equal(chatWrapper().hasAttribute('data-running'), false);
  assert.equal(h.container.querySelector('.dsh-tabw-spinner'), null);
  assert.equal(chatButton().hasAttribute('aria-busy'), false);
  assert.equal(chatButton().title, '对话');
  assert.equal(chatWrapper().querySelector('.dsh-tabw-sr'), null);
  assert.ok(chatWrapper().querySelector('.dsh-tabw-icon svg'), 'Chat icon returns when work ends');
});

test('UI — a running subagent keeps Chat spinning until its work finishes even if the parent is idle', async function (t) {
  const h = await createHarness({ initialChildRunning: true });
  t.after(function () { return h.dispose(); });
  assert.ok(h.container.querySelector('.dsh-tabw-spinner'), 'initial running subagent is reflected on first render');
  await h.setActivity({ child: false });
  assert.equal(h.container.querySelector('.dsh-tabw-spinner'), null);
  await h.setActivity({ main: false, child: true });
  assert.ok(h.container.querySelector('.dsh-tabw-spinner'));
  await h.setActivity({ main: true, child: false });
  assert.ok(h.container.querySelector('.dsh-tabw-spinner'));
  await h.setActivity({ main: false, child: false });
  assert.equal(h.container.querySelector('.dsh-tabw-spinner'), null);
});

test('UI — a fresh mount restores the persisted tabs and active panel from localStorage', async function (t) {
  const first = await createHarness();
  await first.selectPanel('plugins');
  await first.selectPanel('tasks');
  await first.selectPanel('plugins');
  assert.deepEqual(first.stored(), { tabs: [CONVERSATION, 'plugins', 'tasks'], active: 'plugins' });
  await first.dispose();
  const restored = await createHarness({ preserveStorage: true });
  t.after(function () { return restored.dispose(); });
  assert.deepEqual(restored.labels(), ['对话', '插件', '自动化任务']);
  assert.equal(restored.activeLabel(), '插件');
  assert.deepEqual(restored.selectCalls, ['plugins'], 'saved active panel is re-selected through DSH layout');
});

test('UI — + picker groups central terminal/browser actions before panels and exposes effective shortcuts', async function (t) {
  const h = await createHarness({ native: true });
  t.after(function () { return h.dispose(); });
  const add = h.container.querySelector('.dsh-tabw-add');
  await h.click(add);
  const picker = h.container.querySelector('#dsh-tabw-picker');
  assert.equal(picker.querySelector('.dsh-tabw-pickerHint').textContent, '左侧面板，或新建终端与浏览器');
  assert.equal(picker.querySelector('.dsh-tabw-menuSection').textContent, '新建内容');
  let rows = Array.from(picker.querySelectorAll('.dsh-tabw-menuItem'));
  assert.deepEqual(rows.map(function (row) { return row.querySelector('.dsh-tabw-menuLabel').textContent; }), ['新建终端', '新建浏览器', '自动化任务', '插件', 'Figma']);
  assertFocus(rows[0], 'the first native action receives focus when there is no closed history');
  const terminalRow = picker.querySelector('[data-dsh-tabw-native="terminal"]');
  const terminalMain = terminalRow.querySelector('[data-dsh-tabw-action="new-terminal"]');
  const shellToggle = terminalRow.querySelector('.dsh-tabw-shellToggle');
  const browserButton = picker.querySelector('[data-dsh-tabw-action="new-browser"]');
  assert.equal(terminalMain.getAttribute('aria-keyshortcuts'), 'Control+Backquote');
  assert.equal(browserButton.getAttribute('aria-keyshortcuts'), 'Meta+T');
  assert.equal(terminalRow.querySelector('.dsh-tabw-shortcut').textContent, '⌃' + BT);
  assert.equal(browserButton.querySelector('.dsh-tabw-shortcut').textContent, '⌘T');
  assert.equal(terminalMain.closest('.dsh-tabw-nativeGroup').getAttribute('aria-labelledby'), 'dsh-tabw-native-heading');
  assert.equal(terminalRow.textContent.includes('已打开'), false, 'native action has no opened-tab state');
  assert.equal(browserButton.textContent.includes('已打开'), false);
  assert.equal(shellToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(shellToggle.getAttribute('aria-label'), '选择 Shell');
  await h.key(terminalMain, 'ArrowDown');
  assertFocus(shellToggle, 'ArrowDown reaches the Shell split-menu trigger');
  await h.key(shellToggle, 'ArrowDown');
  assertFocus(browserButton, 'ArrowDown continues to the browser action');
  await h.key(browserButton, 'Escape');
  assert.equal(h.container.querySelector('.dsh-tabw-picker'), null);
  assertFocus(add);

  await h.run(function () { h.native.setKinds(['browser']); });
  assert.deepEqual(h.runtime.getSnapshot().nativeActions.map(function (action) { return action.kind; }), ['browser']);
  await h.click(add);
  rows = Array.from(h.container.querySelectorAll('.dsh-tabw-menuItem'));
  assert.deepEqual(rows.map(function (row) { return row.querySelector('.dsh-tabw-menuLabel').textContent; }), ['新建浏览器', '自动化任务', '插件', 'Figma']);
  assert.equal(h.container.querySelector('.dsh-tabw-shellToggle'), null, 'the Shell trigger follows terminal availability');
});

test('UI — restore stays first with the native group before global panels', async function (t) {
  const h = await createHarness({ native: true });
  t.after(function () { return h.dispose(); });
  await h.selectPanel('plugins');
  await h.selectPanel('tasks');
  await h.run(function () { h.runtime.closeTab('tasks'); });
  assert.equal(h.runtime.hasClosedTab(), true);
  await h.click(h.container.querySelector('.dsh-tabw-add'));
  const rows = Array.from(h.container.querySelectorAll('.dsh-tabw-menuItem'));
  assert.deepEqual(rows.map(function (row) { return row.querySelector('.dsh-tabw-menuLabel').textContent; }).slice(0, 3), ['重新打开关闭的标签页', '新建终端', '新建浏览器']);
  assertFocus(rows[0], 'restore remains the first item when it exists');
  await h.key(rows[0], 'ArrowDown');
  assertFocus(rows[1], 'native terminal follows restore');
});

test('UI — New terminal and New browser become visible active tabs in the central strip with registered main panels', async function (t) {
  const h = await createHarness({ native: true });
  t.after(function () { return h.dispose(); });
  const add = h.container.querySelector('.dsh-tabw-add');
  await h.click(add);
  await h.click(h.container.querySelector('[data-dsh-tabw-action="new-terminal"]'));
  assert.equal(h.native.openCalls.length, 0, 'the right-sidebar open methods are not used');
  assert.equal(h.container.querySelector('.dsh-tabw-picker'), null);
  assert.deepEqual(h.labels(), ['对话', '终端']);
  assert.equal(h.activeLabel(), '终端');
  const terminalId = h.runtime.getSnapshot().tabs[1];
  assert.equal(h.runtime.getSnapshot().active, terminalId);
  assert.equal(h.mainRegistrations.length, 1, 'a dynamic main panel backs the new central tab');
  assert.equal(h.mainRegistrations[0].options.key, terminalId);
  assert.equal(h.native.terminalViews.length, 1);
  assert.equal(h.native.terminalViews[0].sessionId, 'session-main');
  assert.equal(h.native.terminalViews[0].key, terminalId);
  assert.equal(h.native.terminalViews[0].shellPath, undefined);
  assert.deepEqual(h.stored(), { tabs: [CONVERSATION], active: CONVERSATION }, 'native terminal is live-only, not persisted');

  await h.selectPanel('plugins');
  await h.selectPanel('tasks');
  assert.deepEqual(h.labels(), ['对话', '终端', '插件', '自动化任务']);
  assert.equal(h.activeLabel(), '自动化任务');
  await h.click(add);
  await h.click(h.container.querySelector('[data-dsh-tabw-action="new-browser"]'));
  const snap = h.runtime.getSnapshot();
  const browserId = snap.tabs[snap.tabs.length - 1];
  assert.deepEqual(h.labels(), ['对话', '终端', '插件', '自动化任务', '浏览器']);
  assert.equal(h.activeLabel(), '浏览器', 'new browser is an active tab in the central strip');
  assert.equal(snap.active, browserId);
  assert.equal(h.selectCalls[h.selectCalls.length - 1], browserId, 'DSH main selection is the new browser panel, not Chat');
  assert.equal(h.mainRegistrations.length, 2);
  assert.equal(h.mainRegistrations[1].options.key, browserId);
  assert.equal(h.native.browserInjectCalls.length, 1);
  assert.equal(h.native.browserInjectCalls[0].sessionId, 'session-main');
  assert.equal(h.native.openCalls.length, 0, 'no right-sidebar tab was opened');
  assert.deepEqual(h.stored(), { tabs: [CONVERSATION, 'plugins', 'tasks'], active: CONVERSATION }, 'native tabs are omitted while persistent tabs and order remain');
});

test('UI — native actions launched from a global-panel tab open beside it without switching back to Chat', async function (t) {
  const h = await createHarness({ native: true, active: 'plugins', mounted: null, syncNativeMounted: false });
  t.after(function () { return h.dispose(); });
  assert.deepEqual(h.labels(), ['对话', '插件']);
  assert.equal(h.activeLabel(), '插件');
  await h.click(h.container.querySelector('.dsh-tabw-add'));
  assert.ok(h.container.querySelector('[data-dsh-tabw-action="new-browser"]'), 'native actions remain available on global-panel tabs');
  await h.click(h.container.querySelector('[data-dsh-tabw-action="new-browser"]'));
  const snap = h.runtime.getSnapshot();
  const browserId = snap.tabs[2];
  assert.equal(snap.active, browserId);
  assert.deepEqual(h.labels(), ['对话', '插件', '浏览器']);
  assert.equal(h.activeLabel(), '浏览器');
  assert.equal(h.selectCalls[h.selectCalls.length - 1], browserId, 'selection moves to the new native main panel, never Chat/null');
  assert.equal(h.native.openCalls.length, 0);
  assert.equal(h.mainRegistrations.length, 1);
  assert.equal(h.mainRegistrations[0].options.key, browserId);
  assert.deepEqual(h.stored(), { tabs: [CONVERSATION, 'plugins'], active: CONVERSATION });
});

test('UI — Shell submenu mirrors DSH shell discovery, selection, Escape ordering and abort', async function (t) {
  const h = await createHarness({ native: true });
  t.after(function () { return h.dispose(); });
  const add = h.container.querySelector('.dsh-tabw-add');
  await h.click(add);
  let toggle = h.container.querySelector('.dsh-tabw-shellToggle');
  await h.click(toggle);
  await h.settle();
  let launchCall = h.native.shellsCalls.find(function (call) { return call.kind === 'launchShells'; });
  assert.ok(launchCall && launchCall.signal, 'discovery receives an abort signal');
  assert.equal(launchCall.sessionId, 'session-main');
  let menu = h.container.querySelector('#dsh-tabw-shell-menu');
  assert.ok(menu);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  let choices = Array.from(menu.querySelectorAll('.dsh-tabw-shellChoice'));
  assert.deepEqual(choices.map(function (choice) { return choice.querySelector('.dsh-tabw-shellName').textContent; }), ['zsh', 'bash']);
  assert.equal(choices[0].getAttribute('data-selected'), 'true');
  assertFocus(choices[0], 'the remembered Shell receives focus');
  await h.key(choices[0], 'Escape');
  assert.equal(h.container.querySelector('#dsh-tabw-shell-menu'), null);
  assert.ok(h.container.querySelector('#dsh-tabw-picker'), 'first Escape closes only the submenu');
  assertFocus(toggle, 'Escape returns to the Shell trigger');
  await h.key(toggle, 'Escape');
  assert.equal(h.container.querySelector('#dsh-tabw-picker'), null);
  assertFocus(add, 'second Escape closes the picker');

  await h.click(add);
  toggle = h.container.querySelector('.dsh-tabw-shellToggle');
  await h.click(toggle);
  await h.settle();
  menu = h.container.querySelector('#dsh-tabw-shell-menu');
  choices = Array.from(menu.querySelectorAll('.dsh-tabw-shellChoice'));
  await h.key(choices[0], 'ArrowDown');
  assertFocus(choices[1]);
  await h.click(choices[1]);
  assert.deepEqual(h.native.shellSelections, ['/bin/bash']);
  assert.equal(h.native.openCalls.length, 0, 'no right-sidebar action is used');
  assert.equal(h.native.terminalViews.length, 1);
  assert.equal(h.native.terminalViews[0].sessionId, 'session-main');
  assert.equal(h.native.terminalViews[0].shellPath, '/bin/bash');
  assert.equal(h.container.querySelector('.dsh-tabw-picker'), null);
  assert.deepEqual(h.labels(), ['对话', '终端']);
  assert.equal(h.activeLabel(), '终端', 'the chosen Shell creates a central Terminal tab');
  assert.equal(h.mainRegistrations.length, 1);
  assert.equal(h.mainRegistrations[0].options.key, h.native.terminalViews[0].key);
});

test('UI — closing the shell submenu aborts an in-flight shell discovery request', async function (t) {
  let capturedSignal = null;
  const h = await createHarness({
    native: true,
    launchShells: function (sessionId, signal) { capturedSignal = signal; return new Promise(function () {}); }
  });
  t.after(function () { return h.dispose(); });
  await h.click(h.container.querySelector('.dsh-tabw-add'));
  const toggle = h.container.querySelector('.dsh-tabw-shellToggle');
  toggle.focus();
  await h.click(toggle);
  assert.ok(capturedSignal);
  assert.match(h.container.querySelector('.dsh-tabw-shellStatus').textContent, /正在读取 Shell/);
  assertFocus(toggle, 'focus stays on the trigger while shells load');
  await h.key(toggle, 'Escape');
  assert.equal(h.container.querySelector('#dsh-tabw-shell-menu'), null);
  assert.ok(h.container.querySelector('#dsh-tabw-picker'));
  assert.equal(capturedSignal.aborted, true, 'closing the submenu aborts the pending discovery');
  assertFocus(toggle);
});

test('UI — Shell discovery failure announces its state and Retry loads choices', async function (t) {
  let attempts = 0;
  const h = await createHarness({
    native: true,
    launchShells: function () {
      attempts += 1;
      if (attempts === 1) return Promise.reject(new Error('shell discovery unavailable'));
      return Promise.resolve({ shells: [{ name: 'zsh', path: '/bin/zsh' }], selectedShell: '/bin/zsh' });
    }
  });
  t.after(function () { return h.dispose(); });
  await h.click(h.container.querySelector('.dsh-tabw-add'));
  await h.click(h.container.querySelector('.dsh-tabw-shellToggle'));
  await h.settle();
  assert.match(h.container.querySelector('.dsh-tabw-shellMenu').textContent, /Shell 列表加载失败/);
  const retry = h.container.querySelector('.dsh-tabw-shellRetry');
  assert.ok(retry);
  assertFocus(retry, 'a failed Shell load focuses Retry');
  await h.click(retry);
  await h.settle();
  const choices = Array.from(h.container.querySelectorAll('.dsh-tabw-shellChoice'));
  assert.equal(choices.length, 1);
  assert.equal(choices[0].querySelector('.dsh-tabw-shellName').textContent, 'zsh');
  assert.equal(h.native.shellRequests, 2);
});