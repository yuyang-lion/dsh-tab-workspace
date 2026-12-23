/**
 * Main-area adapter for DSH's own terminal and browser renderers.
 * The native body entries stay owned by DSH; we only give them a main-slot
 * mount point, the same scoped hooks they receive in the right sidebar, and
 * lifecycle owned by this tab strip.
 */
import * as React from 'react';
import { appendTerminalOutput } from './overview/logic.js';

const h = React.createElement;
const PREFIXES = { terminal: 'tabw:terminal:', browser: 'tabw:browser:' };
const BODY_KEYS = {
  terminal: '@deepseek-ai/dsh-client-ui-sidebar-terminal',
  browser: '@deepseek-ai/dsh-client-ui-sidebar-browser'
};

export function nativeTabKind(id) {
  if (typeof id !== 'string') return null;
  if (id.indexOf(PREFIXES.terminal) === 0) return 'terminal';
  if (id.indexOf(PREFIXES.browser) === 0) return 'browser';
  return null;
}

export function isNativeTabId(id) { return nativeTabKind(id) !== null; }

function service(ctx, name) {
  try {
    if (ctx && typeof ctx.get === 'function') {
      const found = ctx.get(name, false);
      if (found !== undefined && found !== null) return found;
    }
  } catch (error) {}
  try { return ctx ? ctx[name] : undefined; } catch (error) { return undefined; }
}

const absentSnapshot = function () { return undefined; };
const noopSubscribe = function () { return function () {}; };
const identity = function (value) { return value; };
const bindings = new WeakMap();
function observableBinding(source) {
  let binding = bindings.get(source);
  if (!binding) {
    binding = { subscribe: source.subscribe.bind(source), getSnapshot: source.getSnapshot.bind(source) };
    bindings.set(source, binding);
  }
  return binding;
}
function useObservable(source, selector) {
  const binding = source && typeof source.subscribe === 'function' && typeof source.getSnapshot === 'function' ? observableBinding(source) : null;
  const value = React.useSyncExternalStore(
    binding ? binding.subscribe : noopSubscribe,
    binding ? binding.getSnapshot : absentSnapshot
  );
  return (selector || identity)(value);
}

function useLocaleRevision(ctx) {
  const [, force] = React.useReducer(function (n) { return n + 1; }, 0);
  React.useEffect(function () {
    let dispose = function () {};
    try { dispose = ctx.locale.subscribe(force) || dispose; } catch (error) {}
    return function () { try { dispose(); } catch (error) {} };
  }, [ctx]);
}

class NativeBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) {
    try { console.error('[dsh-tab-workspace] native content failed', error); } catch (ignored) {}
  }
  render() {
    if (this.state.failed) return h('section', { className: 'dsh-tabw-nativeFallback', role: 'alert' }, this.props.message);
    return this.props.children;
  }
}

function findBodyEntry(ctx, kind) {
  try {
    const entries = ctx.slots.entriesOfSlot('sidebar.right.pane.tab') || [];
    const wanted = BODY_KEYS[kind];
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry || typeof entry.component !== 'function') continue;
      if (entry.options && entry.options.key === wanted) return entry;
      if (entry.module === wanted) return entry;
    }
  } catch (error) {}
  return null;
}

function makeLocalStore() {
  let state = { byTab: {} };
  const listeners = new Set();
  function notify() { Array.from(listeners).forEach(function (listener) { try { listener(); } catch (error) {} }); }
  const actions = {
    replace: function (tabId, value) { state = { byTab: Object.assign({}, state.byTab, { [tabId]: value }) }; notify(); },
    forget: function (tabId) {
      if (!Object.prototype.hasOwnProperty.call(state.byTab, tabId)) return;
      const byTab = Object.assign({}, state.byTab); delete byTab[tabId]; state = { byTab: byTab }; notify();
    }
  };
  return {
    getSnapshot: function () { return state; },
    subscribe: function (listener) { listeners.add(listener); return function () { listeners.delete(listener); }; },
    actions: actions
  };
}

/** Prefer DSH's live session-scoped Browser store when the renderer exposes it. */
function browserStore(ctx, entry, sessionId) {
  try {
    const slots = ctx.slots;
    const adapter = slots && slots._scopes && slots._scopes.get && slots._scopes.get('session');
    const binding = adapter && adapter.current && typeof adapter.current.getSnapshot === 'function' ? adapter.current.getSnapshot() : null;
    if (binding && binding.key === sessionId && binding.ctx && entry.store) {
      const host = typeof slots._host === 'function' ? slots._host() : slots._host;
      if (host && typeof host.storeOf === 'function') {
        const store = host.storeOf(entry, binding);
        if (store && typeof store.getSnapshot === 'function' && typeof store.subscribe === 'function' && store.actions) return store;
      }
    }
  } catch (error) {}
  return makeLocalStore();
}

export function createNativeTabsHost(ctx, options) {
  options = options || {};
  const records = new Map();
  let nextId = 0;
  function notifyActivity() {
    if (disposed) return;
    try { if (typeof options.onActivity === 'function') options.onActivity(); } catch (error) {}
  }
  let disposed = false;
  let retentionInstalled = false;
  let retainedSidebarTabs = [];
  let terminalsService = null;
  let retentionUnsubscribe = noopSubscribe;
  let retentionQueued = false;

  function themeSource() {
    const theme = service(ctx, 'theme');
    if (!theme || typeof theme.getTheme !== 'function') return undefined;
    return {
      getSnapshot: theme.getTheme.bind(theme),
      subscribe: function (listener) {
        try { return ctx.on('theme/change', listener) || noopSubscribe(); } catch (error) { return noopSubscribe(); }
      }
    };
  }

  function terminalTabsForRetention() {
    const tabs = [];
    records.forEach(function (record) { if (record.kind === 'terminal') tabs.push({ sessionId: record.sessionId, tabId: record.id, contentId: record.contentId }); });
    return tabs;
  }

  function retentionUnion(sidebarTabs) {
    const base = Array.isArray(sidebarTabs) ? sidebarTabs : [];
    const extra = terminalTabsForRetention();
    const result = base.slice();
    const seen = new Set(result.map(function (tab) { return tab.tabId; }));
    for (let i = 0; i < extra.length; i += 1) if (!seen.has(extra[i].tabId)) result.push(extra[i]);
    return result;
  }

  function retainedTerminalTabs() {
    try {
      const sidebar = service(ctx, 'sidebarRight');
      const open = sidebar && sidebar.openTabs && typeof sidebar.openTabs.getSnapshot === 'function' ? sidebar.openTabs.getSnapshot() : [];
      return Array.isArray(open) ? open.filter(function (tab) { return tab && tab.kind === 'terminal'; }) : [];
    } catch (error) { return []; }
  }

  function refreshTerminalRetention() {
    if (!retentionInstalled || !terminalsService) return;
    retainedSidebarTabs = retainedTerminalTabs();
    try { terminalsService.retainTabs(retentionUnion(retainedSidebarTabs)); } catch (error) {}
  }

  // The built-in sidebar terminal plugin also calls retainTabs on every sidebar
  // tab change. Reapply our union in a microtask as well, without replacing host
  // methods: whichever subscriber runs last settles on the correct union.
  function queueRetentionRefresh() {
    if (retentionQueued || disposed) return;
    retentionQueued = true;
    const run = function () { retentionQueued = false; if (!disposed) refreshTerminalRetention(); };
    if (typeof queueMicrotask === 'function') queueMicrotask(run); else setTimeout(run, 0);
  }

  function installTerminalRetention() {
    if (retentionInstalled) return true;
    const terminals = service(ctx, 'webTerminals');
    if (!terminals || typeof terminals.retainTabs !== 'function') return false;
    retainedSidebarTabs = retainedTerminalTabs();
    terminalsService = terminals; retentionInstalled = true;
    const sidebar = service(ctx, 'sidebarRight');
    const openTabs = sidebar && sidebar.openTabs;
    if (openTabs && typeof openTabs.subscribe === 'function') {
      try {
        retentionUnsubscribe = openTabs.subscribe(function () {
          retainedSidebarTabs = retainedTerminalTabs();
          refreshTerminalRetention();
          queueRetentionRefresh();
        }) || noopSubscribe;
      } catch (error) { retentionUnsubscribe = noopSubscribe; }
    }
    refreshTerminalRetention();
    return true;
  }

  function restoreTerminalRetention() {
    if (!retentionInstalled || !terminalsService) return;
    retentionInstalled = false;
    try { retentionUnsubscribe(); } catch (error) {}
    retentionUnsubscribe = noopSubscribe;
    const baseline = retainedTerminalTabs();
    try { terminalsService.retainTabs(baseline); } catch (error) {}
    terminalsService = null;
  }

  function makeTabInfo(record, actions, params) {
    const tab = {
      id: record.id, kind: record.kind, title: record.kind === 'terminal' ? 'Terminal' : 'Browser',
      visible: true,
      signal: record.abort.signal,
      navigation: { address: record.contentId, params: params || {}, revision: 0 },
      actions: actions
    };
    return function useTabInfo() {
      return { sidebar: { expanded: true, fullscreen: false }, panel: { id: 'main', isFloating: false }, tab: tab };
    };
  }

  function registerMain(record, component) {
    try {
      const dispose = ctx.slots.register({ name: 'main', key: record.id, label: function () { return record.kind === 'terminal' ? 'Terminal' : 'Browser'; } }, component);
      return typeof dispose === 'function' ? dispose : null;
    } catch (error) {
      try { console.error('[dsh-tab-workspace] could not register native main panel', error); } catch (ignored) {}
      return null;
    }
  }

  function createTerminal(id, sessionId, entry, shellPath) {
    const terminals = service(ctx, 'webTerminals');
    if (!terminals || typeof terminals.view !== 'function') return null;
    installTerminalRetention();
    const contentId = id;
    const view = terminals.view(sessionId, id, contentId, undefined, shellPath);
    const abort = new AbortController();
    let commands = null;
    let record;
    const actions = {
      bindCommands: function (next) { commands = next || null; return function () { if (commands === next) commands = null; }; },
      openResource: function () {},
      openTab: function (kind, opts) {
        if (kind !== 'terminal') return;
        if (typeof options.openFromContent === 'function') options.openFromContent('terminal', { replaceId: opts && opts.replaceTab === true ? id : null });
      },
      close: function () { if (typeof options.closeTab === 'function') options.closeTab(id); }
    };
    const useTabInfo = makeTabInfo({ id: id, kind: 'terminal', contentId: contentId, abort: abort }, actions, shellPath ? { shellPath: shellPath } : {});
    const useTerminal = function (_key, selector) { return useObservable(view.state, selector); };
    const useTheme = function (selector) { return useObservable(record.theme, selector); };
    const terminalView = function (key) { return key === id ? view : undefined; };
    const namespace = entry.locale || 'sidebarTerminal';
    record = { id: id, kind: 'terminal', sessionId: sessionId, contentId: contentId, view: view, abort: abort, theme: themeSource(), entry: entry, lastScreen: '', lastRenderRevision: -1, previewTitle: '', running: false, cwd: '', unsubscribeState: null };
    function refreshTerminalPreview() {
      if (disposed) return;
      let state;
      try { state = view.state && typeof view.state.getSnapshot === 'function' ? view.state.getSnapshot() : undefined; } catch (error) { state = undefined; }
      if (!state) return;
      const render = state.render;
      if (render && render.frame && render.revision !== record.lastRenderRevision) {
        record.lastRenderRevision = render.revision;
        if (render.frame.type === 'snapshot' && typeof render.frame.screen === 'string') {
          record.lastScreen = render.frame.screen;
        } else if (render.frame.type === 'output' && typeof render.frame.data === 'string') {
          record.lastScreen = appendTerminalOutput(record.lastScreen, render.frame.data, 24000);
        }
      }
      const info = state.info;
      record.previewTitle = info && typeof info.title === 'string' && info.title.trim() ? info.title.trim() : (typeof state.title === 'string' ? state.title.trim() : '');
      record.cwd = info && typeof info.cwd === 'string' ? info.cwd : '';
      record.running = !!(info && info.state === 'running' && state.phase === 'connected');
      notifyActivity();
    }
    try { record.unsubscribeState = view.state && typeof view.state.subscribe === 'function' ? view.state.subscribe(refreshTerminalPreview) : null; } catch (error) { record.unsubscribeState = null; }
    refreshTerminalPreview();
    function Panel() {
      useLocaleRevision(ctx);
      const t = ctx.locale.bind(namespace);
      const body = h(entry.component, { useTabInfo: useTabInfo, useTerminal: useTerminal, useTheme: useTheme, view: terminalView, t: t });
      return h(NativeBoundary, { message: ctx.locale.bind('tabWorkspace')('nativeUnavailable') }, body);
    }
    record.slotDispose = registerMain(record, Panel);
    if (!record.slotDispose) {
      try { terminals.close(sessionId, id, contentId, view.id); } catch (error) {}
      return null;
    }
    records.set(id, record);
    refreshTerminalRetention();
    return record;
  }

  function createBrowser(id, sessionId, entry, initialUrl) {
    if (!entry || typeof entry.inject !== 'function') return null;
    const abort = new AbortController();
    const store = browserStore(ctx, entry, sessionId);
    let injected;
    try { injected = entry.inject(sessionId, store.actions); } catch (error) { injected = null; }
    if (!injected || typeof injected.mount !== 'function') return null;
    let commands = null;
    const actions = {
      bindCommands: function (next) { commands = next || null; return function () { if (commands === next) commands = null; }; },
      openResource: function () {},
      openTab: function (kind, opts) {
        if (kind !== 'browser') return;
        if (typeof options.openFromContent === 'function') options.openFromContent('browser', { url: opts && opts.params && opts.params.url });
      },
      close: function () { if (typeof options.closeTab === 'function') options.closeTab(id); }
    };
    const useTabInfo = makeTabInfo({ id: id, kind: 'browser', contentId: id, abort: abort }, actions, initialUrl ? { url: initialUrl } : {});
    const useStore = function (selector) { return useObservable(store, selector); };
    const useBrowserState = function (key, selector) {
      const source = injected.keyedHooks && injected.keyedHooks.browserState ? injected.keyedHooks.browserState(key) : undefined;
      return useObservable(source, selector);
    };
    const namespace = entry.locale || 'sidebarBrowser';
    const record = { id: id, kind: 'browser', sessionId: sessionId, contentId: id, abort: abort, entry: entry, previewTitle: '', url: initialUrl || '', loading: false, running: false, issue: '', unsubscribeState: null };
    let browserStateSource;
    try { browserStateSource = injected.keyedHooks && typeof injected.keyedHooks.browserState === 'function' ? injected.keyedHooks.browserState(id) : undefined; } catch (error) { browserStateSource = undefined; }
    function refreshBrowserPreview() {
      if (disposed) return;
      let state;
      try { state = browserStateSource && typeof browserStateSource.getSnapshot === 'function' ? browserStateSource.getSnapshot() : undefined; } catch (error) { state = undefined; }
      if (state && state.frame) {
        const target = state.frame.target;
        if (target) {
          if (typeof target.title === 'string' && target.title.trim()) record.previewTitle = target.title.trim();
          if (typeof target.url === 'string' && target.url) record.url = target.url;
        }
        record.loading = state.frame.loading === true;
        record.issue = state.frame.error && typeof state.frame.error.description === 'string' ? state.frame.error.description : '';
      } else if (store && typeof store.getSnapshot === 'function') {
        try {
          const stored = store.getSnapshot();
          const saved = stored && stored.byTab ? stored.byTab[id] : undefined;
          const entries = saved && Array.isArray(saved.entries) ? saved.entries : [];
          const target = entries[typeof saved.index === 'number' ? saved.index : entries.length - 1];
          if (target) {
            if (typeof target.title === 'string' && target.title.trim()) record.previewTitle = target.title.trim();
            if (typeof target.url === 'string' && target.url) record.url = target.url;
          }
        } catch (error) {}
      }
      record.running = record.loading === true;
      notifyActivity();
    }
    try { record.unsubscribeState = browserStateSource && typeof browserStateSource.subscribe === 'function' ? browserStateSource.subscribe(refreshBrowserPreview) : null; } catch (error) { record.unsubscribeState = null; }
    refreshBrowserPreview();
    function Panel() {
      useLocaleRevision(ctx);
      const t = ctx.locale.bind(namespace);
      const body = h(entry.component, {
        mount: injected.mount, loadUrl: injected.loadUrl, restore: injected.restore, goBack: injected.goBack,
        goForward: injected.goForward, reload: injected.reload, setSandbox: injected.setSandbox,
        useBrowserState: useBrowserState, useStore: useStore, actions: store.actions, useTabInfo: useTabInfo, t: t
      });
      return h(NativeBoundary, { message: ctx.locale.bind('tabWorkspace')('nativeUnavailable') }, body);
    }
    record.slotDispose = registerMain(record, Panel);
    if (!record.slotDispose) { try { abort.abort(); } catch (error) {} return null; }
    records.set(id, record);
    return record;
  }

  function create(kind, createOptions) {
    if (disposed) return null;
    if (kind !== 'terminal' && kind !== 'browser') return null;
    createOptions = createOptions || {};
    const sessionId = (typeof createOptions.sessionId === 'string' && createOptions.sessionId)
      ? createOptions.sessionId
      : (typeof options.getSessionId === 'function' ? options.getSessionId() : undefined);
    if (!sessionId) return null;
    const entry = findBodyEntry(ctx, kind);
    if (!entry) return null;
    nextId += 1;
    const id = PREFIXES[kind] + String(nextId);
    if (kind === 'terminal') return createTerminal(id, sessionId, entry, createOptions.shellPath);
    return createBrowser(id, sessionId, entry, createOptions.url);
  }

  function dispose(id) {
    const record = records.get(id);
    if (!record) return false;
    records.delete(id);
    try { if (typeof record.unsubscribeState === 'function') record.unsubscribeState(); } catch (error) {}
    try { record.abort.abort(); } catch (error) {}
    try { if (record.kind === 'terminal' && record.view && terminalsService) terminalsService.close(record.sessionId, record.id, record.contentId, record.view.id); } catch (error) {}
    try { record.slotDispose(); } catch (error) {}
    if (record.kind === 'terminal') refreshTerminalRetention();
    return true;
  }

  function disposeAll() {
    disposed = true;
    Array.from(records.keys()).forEach(function (id) { dispose(id); });
    restoreTerminalRetention();
  }

  function preview(id) {
    const record = records.get(id);
    if (!record || disposed) return undefined;
    if (record.kind === 'terminal') {
      return {
        kind: 'terminal', title: record.previewTitle || '', running: record.running === true,
        lines: record.lastScreen || '', cwd: record.cwd || '',
      };
    }
    return {
      kind: 'browser', title: record.previewTitle || '', running: record.running === true,
      loading: record.loading === true, url: record.url || '', issue: record.issue || '',
    };
  }

  return {
    create: create,
    dispose: dispose,
    disposeAll: disposeAll,
    preview: preview,
    has: function (id) { return records.has(id); }
  };
}
