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
      subscribe() { return function () {}; }
    },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'shell.overlay');
        unregister = callback();
      },
      register(entryOptions, component) {
        registered = { options: entryOptions, component };
        return function () { registered = null; };
      },
      subscribe(key, listener) {
        const set = key === 'main' ? mainListeners : key === 'sidebar.panellist' ? sidebarListeners : null;
        if (set) set.add(listener);
        return function () { if (set) set.delete(listener); };
      },
      entriesOfSlot(key) {
        if (key === 'main') return main.map(function (id) { return { options: { key: id } }; });
        if (key === 'sidebar.panellist') return sidebar;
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
    ctx, runtime, root, selectCalls,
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
