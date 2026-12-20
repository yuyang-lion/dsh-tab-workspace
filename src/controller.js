/**
 * Runtime controller: owns tab state for one mounted DSH Client plugin,
 * mirrors DSH's active main-panel selection into a tab list, persists it,
 * tracks whether the current conversation (or its subagents) is running,
 * and exposes an immutable snapshot plus activity query to the React view.
 */
import {
  CONVERSATION,
  GRACE_MS,
  STORAGE_KEY,
  normalizeTabs,
  parseStored,
  serializeState,
  openPanel,
  closePanel,
  closeOtherTabs,
  closeTabsToRight,
  pruneToLive,
  resolveRestore,
  resolveLabel,
  reorderTabs,
  isPanelId
} from './state.js';
import { createNativeTabsHost, isNativeTabId } from './native-tabs.js';

function defaultStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch (error) { return null; }
}

/** Subscribe defensively so one missing DSH service never breaks the bar. */
function listen(source, listener) {
  if (!source || typeof source.subscribe !== 'function') return function () {};
  try {
    const off = source.subscribe(listener);
    return typeof off === 'function' ? off : function () {};
  } catch (error) {
    return function () {};
  }
}

/** Read a declared DSH service defensively; malformed or minimal contexts may lack it. */
function readService(ctx, name) {
  try {
    if (ctx && typeof ctx.get === 'function') {
      const value = ctx.get(name, false);
      if (value !== undefined && value !== null) return value;
    }
  } catch (error) {}
  try {
    if (name === 'sessions') return ctx.sessions;
    if (name === 'uiSession.sessionStatus') return ctx.uiSession && ctx.uiSession.sessionStatus;
    if (name === 'sidebarRight') return ctx.sidebarRight;
    if (name === 'sidebarRightTabs') return ctx.sidebarRightTabs;
    if (name === 'shortcuts') return ctx.shortcuts;
    if (name === 'webTerminals') return ctx.webTerminals;
  } catch (error) {}
  return undefined;
}

/** Native DSH tools that the + menu can open as live tabs in this central workspace. */
const NATIVE_ACTION_DEFS = [
  { kind: 'terminal', shortcutId: 'terminal.new' },
  { kind: 'browser', shortcutId: 'browser.new' }
];

/** DSH exposes a kind through its sidebar guide's "new" entry; follow that, not a hard-coded DSH version. */
function hasNativeGuide(registry, kind) {
  try {
    const definition = registry && typeof registry.get === 'function' ? registry.get(kind) : undefined;
    return !!(definition && Array.isArray(definition.guide) &&
      definition.guide.some(function (entry) { return entry && entry.id === 'new'; }));
  } catch (error) { return false; }
}

/** The current session, including when a global panel occupies DSH's main column and sidebarRight.mounted is unset. */
function readActiveSessionId(ctx) {
  try {
    const sidebar = readService(ctx, 'sidebarRight');
    const mounted = sidebar && sidebar.mounted && typeof sidebar.mounted.getSnapshot === 'function' ? sidebar.mounted.getSnapshot() : undefined;
    if (typeof mounted === 'string' && mounted) return mounted;
  } catch (error) {}
  try {
    const current = ctx && ctx.uiSession && ctx.uiSession.adapter && ctx.uiSession.adapter.current;
    const value = current && typeof current.getSnapshot === 'function' ? current.getSnapshot() : undefined;
    if (value && typeof value.key === 'string' && value.key) return value.key;
  } catch (error) {}
  try {
    const sessions = readService(ctx, 'sessions');
    const list = sessions && sessions.list && typeof sessions.list.getSnapshot === 'function' ? sessions.list.getSnapshot() : undefined;
    const rows = list && list.byId ? Object.keys(list.byId).map(function (key) { return list.byId[key]; }) : [];
    const current = rows.find(function (row) { return row && row.retainedBy && (row.retainedBy.mainView || 0) > 0; });
    if (current && typeof current.id === 'string' && current.id) return current.id;
  } catch (error) {}
  return undefined;
}

/** Snapshot of the two native tools whose DSH sidebar guide is currently available. */
function readNativeActions(ctx) {
  try {
    const sidebar = readService(ctx, 'sidebarRight');
    const registry = readService(ctx, 'sidebarRightTabs');
    if (!sidebar || !registry) return [];
    if (typeof sidebar.openTabIn !== 'function' && typeof sidebar.openTab !== 'function' && typeof sidebar.openTabFromTarget !== 'function') return [];
    const shortcuts = readService(ctx, 'shortcuts');
    const catalog = shortcuts && shortcuts.catalog && typeof shortcuts.catalog.getSnapshot === 'function' ? shortcuts.catalog.getSnapshot() : [];
    const terminals = readService(ctx, 'webTerminals');
    const hasShells = !!(terminals && typeof terminals.launchShells === 'function' && typeof terminals.selectShell === 'function');
    const actions = [];
    for (let i = 0; i < NATIVE_ACTION_DEFS.length; i += 1) {
      const definition = NATIVE_ACTION_DEFS[i];
      if (!hasNativeGuide(registry, definition.kind)) continue;
      const entry = Array.isArray(catalog) ? catalog.find(function (candidate) { return candidate && candidate.id === definition.shortcutId; }) : undefined;
      const keys = entry && Array.isArray(entry.keys) ? entry.keys.filter(function (key) { return typeof key === 'string'; }) : [];
      actions.push(Object.freeze({
        kind: definition.kind,
        keys: Object.freeze(keys),
        aria: entry && typeof entry.aria === 'string' && entry.aria ? entry.aria : undefined,
        hasShellMenu: definition.kind === 'terminal' && hasShells
      }));
    }
    return Object.freeze(actions);
  } catch (error) { return []; }
}

function sameNativeActions(left, right) {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    const a = left[i]; const b = right[i];
    if (!a || !b || a.kind !== b.kind || a.aria !== b.aria || a.hasShellMenu !== b.hasShellMenu || a.keys.length !== b.keys.length) return false;
    for (let j = 0; j < a.keys.length; j += 1) if (a.keys[j] !== b.keys[j]) return false;
  }
  return true;
}

function isSessionRunningIn(id, list, statuses) {
  const summary = list && list.byId ? list.byId[id] : undefined;
  let status;
  try { status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined; } catch (error) {}
  const running = status && status.running !== undefined ? status.running : summary && summary.running;
  return running === true;
}

/** Main conversation or a reachable subagent descendant currently executing. */
function sessionTreeRunning(id, list, statuses) {
  if (isSessionRunningIn(id, list, statuses)) return true;
  const visited = new Set([id]);
  function visit(parentId) {
    const projections = list.projectionsBySession;
    const projection = projections && projections[parentId];
    const catalog = projection && projection.values && projection.values.subagentCatalog;
    if (!Array.isArray(catalog)) return false;
    for (let i = 0; i < catalog.length; i += 1) {
      const entry = catalog[i];
      if (!entry || entry.id === undefined || entry.id === null || visited.has(entry.id)) continue;
      visited.add(entry.id);
      const external = entry.mode === 'external';
      if (!external && isSessionRunningIn(entry.id, list, statuses)) return true;
      const summary = list.byId && list.byId[entry.id];
      const childProjection = projections[entry.id];
      // Mirror DSH's subagent catalog: external leaves and migration-blocked branches do not recurse.
      const migrationRequired = (summary && summary.formatStatus === 'migration-required') ||
        (childProjection && childProjection.state === 'migration-required');
      if (!external && !migrationRequired && visit(entry.id)) return true;
    }
    return false;
  }
  try { return visit(id); } catch (error) { return false; }
}

/** The pinned Chat tab follows DSH's current main-view session. */
function readConversationRunning(ctx) {
  try {
    const sessions = readService(ctx, 'sessions');
    const statusSource = readService(ctx, 'uiSession.sessionStatus');
    if (!sessions || !statusSource || !sessions.list) return false;
    const list = typeof sessions.list.getSnapshot === 'function' ? sessions.list.getSnapshot() : undefined;
    const statuses = typeof statusSource.getSnapshot === 'function' ? statusSource.getSnapshot() : undefined;
    if (!list || !list.byId || !statuses) return false;
    const rows = Object.keys(list.byId).map(function (key) { return list.byId[key]; });
    const current = rows.find(function (row) {
      return row && row.retainedBy && (row.retainedBy.mainView || 0) > 0;
    });
    return current ? sessionTreeRunning(current.id, list, statuses) : false;
  } catch (error) {
    return false;
  }
}

/**
 * @param {any} ctx The DSH Client Cordis context.
 * @param {{ storage?: Storage | null, now?: () => number, graceMs?: number }} [options]
 */
export function createTabWorkspaceRuntime(ctx, options = {}) {
  const hasStorageOption = Object.prototype.hasOwnProperty.call(options, 'storage');
  const storage = hasStorageOption ? options.storage : defaultStorage();
  const now = typeof options.now === 'function' ? options.now : function () { return Date.now(); };
  const graceMs = typeof options.graceMs === 'number' ? options.graceMs : GRACE_MS;

  let stored = { tabs: [CONVERSATION], active: CONVERSATION };
  if (storage) {
    try { stored = parseStored(storage.getItem(STORAGE_KEY)); } catch (error) { stored = parseStored(null); }
  }

  let tabs = normalizeTabs(stored.tabs);
  let active = readActiveFromLayout();
  let restoreCandidate = null;
  const closedStack = [];
  const MAX_CLOSED = 25;
  let startedAt = now();
  let revision = 0;
  let started = false;
  let stopped = false;
  let graceTimer = 0;
  let cleanups = [];
  const listeners = new Set();
  let conversationRunning = readConversationRunning(ctx);
  let nativeActions = readNativeActions(ctx);
  let nativeHost = null;
  // Native terminal/browser tabs are live occurrences, never restored from a previous window.
  tabs = tabs.filter(function (id) { return !isNativeTabId(id); });

  if (active !== CONVERSATION) {
    if (tabs.indexOf(active) === -1 && !isNativeTabId(active)) tabs = openPanel(tabs, active);
  } else {
    restoreCandidate = resolveRestore(tabs, stored.active, active);
  }

  let snapshot = buildSnapshot();

  function buildSnapshot() {
    return Object.freeze({ tabs: tabs.slice(), active: active, revision: revision, nativeActions: nativeActions.slice() });
  }

  function readActiveFromLayout() {
    try {
      const source = ctx && ctx.layout && ctx.layout.panelInfo;
      const value = source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : undefined;
      const id = value && value.activePanelId;
      return id === null || id === undefined ? CONVERSATION : String(id);
    } catch (error) {
      return CONVERSATION;
    }
  }

  function emit() {
    revision += 1;
    snapshot = buildSnapshot();
    const current = Array.from(listeners);
    for (let i = 0; i < current.length; i += 1) {
      try { current[i](); } catch (error) {}
    }
  }

  function persist() {
    if (!storage) return;
    try {
      const savedTabs = tabs.filter(function (id) { return !isNativeTabId(id); });
      const savedActive = isNativeTabId(active) ? CONVERSATION : active;
      storage.setItem(STORAGE_KEY, serializeState(savedTabs, savedActive));
    } catch (error) {}
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    listeners.add(listener);
    return function () { listeners.delete(listener); };
  }

  function getSnapshot() { return snapshot; }
  function isTabRunning(id) { return id === CONVERSATION && conversationRunning; }

  function refreshNativeActions() {
    const next = readNativeActions(ctx);
    if (sameNativeActions(next, nativeActions)) return false;
    nativeActions = next;
    return true;
  }

  function nativeActionsChanged() {
    if (refreshNativeActions() && started && !stopped) emit();
  }

  function refreshActivity() {
    const next = readConversationRunning(ctx);
    if (next === conversationRunning) return;
    conversationRunning = next;
    if (started && !stopped) emit();
  }

  function liveMainKeys() {
    const keys = new Set();
    let entries = [];
    try { entries = ctx.slots.entriesOfSlot('main'); } catch (error) { entries = []; }
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const key = entry && entry.options ? entry.options.key : undefined;
      if (typeof key === 'string') keys.add(key);
    }
    return keys;
  }

  function tryRestore() {
    if (stopped || !restoreCandidate) return;
    if (readActiveFromLayout() !== CONVERSATION) { restoreCandidate = null; return; }
    if (!liveMainKeys().has(restoreCandidate)) {
      if (now() - startedAt > graceMs) restoreCandidate = null;
      return;
    }
    const target = restoreCandidate;
    restoreCandidate = null;
    try { ctx.layout.selectPanel(target); } catch (error) {}
  }

  function syncActive() {
    restoreCandidate = null;
    const next = readActiveFromLayout();
    let changed = false;
    if (next !== CONVERSATION && tabs.indexOf(next) === -1) {
      const previous = tabs;
      tabs = openPanel(tabs, next);
      recordClosed(previous.filter(function (id) { return id !== CONVERSATION && tabs.indexOf(id) === -1; }));
      changed = true;
    }
    if (next !== CONVERSATION) forgetClosed([next]);
    if (active !== next) { active = next; changed = true; }
    if (changed) { persist(); emit(); }
  }

  function syncRegistry() {
    if (stopped) return;
    if (now() - startedAt > graceMs) {
      const before = tabs;
      const pruned = pruneToLive(before, active, liveMainKeys());
      const changed = pruned.tabs.length !== before.length || pruned.active !== active;
      if (changed) {
        tabs = pruned.tabs;
        active = pruned.active;
        disposeRemovedNative(before, tabs);
        persist();
      }
    }
    tryRestore();
    emit();
  }

  /**
   * Attach to DSH layout and slot changes. The returned disposer detaches all
   * subscriptions and timers; it is registered with ctx.effect() by apply().
   */
  function start() {
    if (started) return function () {};
    started = true;
    stopped = false;
    startedAt = now();
    const offLayout = listen(ctx.layout && ctx.layout.panelInfo, syncActive);
    const offMain = listenKeyed(ctx.slots, 'main', syncRegistry);
    const offSidebar = listenKeyed(ctx.slots, 'sidebar.panellist', syncRegistry);
    const offLocale = listen(ctx.locale, syncRegistry);
    const sessions = readService(ctx, 'sessions');
    const statusSource = readService(ctx, 'uiSession.sessionStatus');
    const offSessionList = listen(sessions && sessions.list, refreshActivity);
    const offSessionStatus = listen(statusSource, refreshActivity);
    const offNativeTypes = listen(readService(ctx, 'sidebarRightTabs'), nativeActionsChanged);
    const shortcuts = readService(ctx, 'shortcuts');
    const offShortcutCatalog = listen(shortcuts && shortcuts.catalog, nativeActionsChanged);
    cleanups = [offLayout, offMain, offSidebar, offLocale, offSessionList, offSessionStatus, offNativeTypes, offShortcutCatalog];
    graceTimer = setTimeout(function () {
      graceTimer = 0;
      if (!stopped) syncRegistry();
    }, Math.max(0, graceMs + 60));
    tryRestore();
    refreshActivity();
    nativeActionsChanged();
    return stop;
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    started = false;
    restoreCandidate = null;
    conversationRunning = false;
    if (nativeHost) { try { nativeHost.disposeAll(); } catch (error) {} nativeHost = null; }
    if (graceTimer) { clearTimeout(graceTimer); graceTimer = 0; }
    const current = cleanups;
    cleanups = [];
    for (let i = 0; i < current.length; i += 1) {
      try { current[i](); } catch (error) {}
    }
  }

  function chooseTab(id) {
    const target = id === CONVERSATION ? null : id;
    try { ctx.layout.selectPanel(target); } catch (error) {}
  }

  function disposeRemovedNative(before, after) {
    if (!nativeHost) return;
    for (let i = 0; i < before.length; i += 1) {
      const id = before[i];
      if (after.indexOf(id) === -1 && isNativeTabId(id)) {
        try { nativeHost.dispose(id); } catch (error) {}
      }
    }
  }

  function closeTab(id) {
    const result = closePanel(tabs, active, id);
    if (!result) return;
    const beforeClose = tabs;
    recordClosed([id]);
    tabs = result.tabs;
    active = result.active;
    persist();
    emit();
    if (result.select !== null) chooseTab(result.select);
    disposeRemovedNative(beforeClose, tabs);
  }

  function recordClosed(ids) {
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      if (!isPanelId(id) || isNativeTabId(id)) continue;
      forgetClosed([id]);
      closedStack.push(id);
    }
    while (closedStack.length > MAX_CLOSED) closedStack.shift();
  }

  /** A panel opened again through the sidebar/picker is no longer "closed". */
  function forgetClosed(ids) {
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = closedStack.length - 1; j >= 0; j -= 1) {
        if (closedStack[j] === ids[i]) closedStack.splice(j, 1);
      }
    }
  }

  /** Reorder one panel tab using another tab as the drop anchor. */
  function reorderTab(id, targetId, after) {
    const next = reorderTabs(tabs, id, targetId === undefined ? null : targetId, after === true);
    let changed = next.length !== tabs.length;
    if (!changed) {
      for (let i = 0; i < next.length; i += 1) {
        if (next[i] !== tabs[i]) { changed = true; break; }
      }
    }
    if (!changed) return false;
    tabs = next;
    persist();
    emit();
    return true;
  }

  /** Close all closable tabs except the one the action was invoked on. */
  function closeOtherTabsFor(id) {
    const result = closeOtherTabs(tabs, active, id);
    if (!result) return false;
    const beforeClose = tabs;
    recordClosed(result.closed);
    tabs = result.tabs;
    active = result.active;
    persist();
    emit();
    if (result.select !== null) chooseTab(result.select);
    disposeRemovedNative(beforeClose, tabs);
    return true;
  }

  /** Close every closable tab to the right of the supplied tab. */
  function closeRightTabsFor(id) {
    const result = closeTabsToRight(tabs, active, id);
    if (!result) return false;
    const beforeClose = tabs;
    recordClosed(result.closed);
    tabs = result.tabs;
    active = result.active;
    persist();
    emit();
    if (result.select !== null) chooseTab(result.select);
    disposeRemovedNative(beforeClose, tabs);
    return true;
  }

  /** Whether at least one recently closed panel could be restored right now. */
  function hasClosedTab() {
    if (closedStack.length === 0) return false;
    const live = liveMainKeys();
    for (let i = closedStack.length - 1; i >= 0; i -= 1) {
      const id = closedStack[i];
      if (!tabs.includes(id) && live.has(id)) return true;
    }
    return false;
  }

  /** Reopen the most recent closed panel that is still available. */
  function reopenClosedTab() {
    let live = null;
    while (closedStack.length > 0) {
      const id = closedStack.pop();
      if (!isPanelId(id) || isNativeTabId(id) || tabs.indexOf(id) !== -1) continue;
      if (live === null) live = liveMainKeys();
      if (!live.has(id)) continue;
      const previous = tabs;
      tabs = openPanel(tabs, id);
      recordClosed(previous.filter(function (item) { return item !== CONVERSATION && tabs.indexOf(item) === -1; }));
      forgetClosed([id]);
      active = id;
      persist();
      emit();
      chooseTab(id);
      return true;
    }
    return false;
  }

  function ensureNativeHost() {
    if (nativeHost) return nativeHost;
    nativeHost = createNativeTabsHost(ctx, {
      getSessionId: function () { return readActiveSessionId(ctx); },
      openFromContent: function (kind, childOptions) { return openNativeAction(kind, childOptions || {}); },
      closeTab: function (id) { closeTab(id); }
    });
    return nativeHost;
  }

  /**
   * Create a DSH terminal/browser as a normal tab in the central tab strip.
   * The native body is mounted through a dynamically registered DSH main slot;
   * it never opens a right-sidebar tab or moves the active selection to Chat.
   */
  function openNativeAction(kind, options) {
    options = options || {};
    if (kind !== 'terminal' && kind !== 'browser') return false;
    if (!nativeActions.some(function (action) { return action.kind === kind; })) return false;
    let created = null;
    try {
      const input = {};
      if (kind === 'terminal' && typeof options.shellPath === 'string' && options.shellPath) {
        input.shellPath = options.shellPath;
        const terminals = readService(ctx, 'webTerminals');
        if (terminals && typeof terminals.selectShell === 'function') terminals.selectShell(options.shellPath);
      }
      if (kind === 'browser' && typeof options.url === 'string' && options.url) input.url = options.url;
      created = ensureNativeHost().create(kind, input);
    } catch (error) {
      try { console.error('[dsh-tab-workspace] could not create native content tab', error); } catch (ignored) {}
      created = null;
    }
    if (!created || typeof created.id !== 'string' || !created.id) return false;
    const id = created.id;
    const before = tabs;
    const previousActive = active;
    const next = openPanel(tabs, id);
    if (next === tabs) { try { nativeHost.dispose(id); } catch (error) {} return false; }
    tabs = next;
    active = id;
    recordClosed(before.filter(function (item) { return item !== CONVERSATION && tabs.indexOf(item) === -1; }));
    forgetClosed([id]);
    try { ctx.layout.selectPanel(id); } catch (error) {
      // The slot is already registered, so this is only a defensive fallback for malformed hosts.
      try { console.error('[dsh-tab-workspace] could not select native main tab', error); } catch (ignored) {}
      tabs = before; active = previousActive;
      try { nativeHost.dispose(id); } catch (ignored) {}
      persist(); emit();
      return false;
    }
    persist();
    emit();
    if (typeof options.replaceId === 'string' && options.replaceId !== id && tabs.indexOf(options.replaceId) !== -1) closeTab(options.replaceId);
    return true;
  }

  /** Ask DSH's terminal service for the shells shown by its native sidebar picker. */
  function loadNativeShells(signal) {
    try {
      const terminals = readService(ctx, 'webTerminals');
      const sessionId = readActiveSessionId(ctx);
      if (!terminals || typeof terminals.launchShells !== 'function' || !sessionId) {
        return Promise.reject(new Error('DSH terminal shell menu is unavailable'));
      }
      return Promise.resolve(terminals.launchShells(sessionId, signal));
    } catch (error) { return Promise.reject(error); }
  }

  /**
   * Current sidebar panel metadata for tab titles, icons and the + picker.
   * Recomputed per call so third-party label thunks follow locale changes.
   */
  function getCatalog() {
    const metadata = new Map();
    const panelMetadata = [];
    try {
      const mainEntries = ctx.slots.entriesOfSlot('main') || [];
      const live = new Set();
      for (let i = 0; i < mainEntries.length; i += 1) {
        const entry = mainEntries[i];
        const key = entry && entry.options ? entry.options.key : undefined;
        if (typeof key === 'string') live.add(key);
      }
      const sidebarEntries = ctx.slots.entriesOfSlot('sidebar.panellist') || [];
      let sequence = 0;
      for (let i = 0; i < sidebarEntries.length; i += 1) {
        const entry = sidebarEntries[i];
        const options = entry && entry.options ? entry.options : null;
        const rawId = options ? options.id : undefined;
        if (rawId === undefined || rawId === null) continue;
        const id = String(rawId);
        if (id === CONVERSATION || metadata.has(id) || !live.has(id)) continue;
        const label = resolveLabel(options.label) || id;
        const order = typeof options.order === 'number' ? options.order : 0;
        metadata.set(id, { label: label, icon: entry.component || null });
        panelMetadata.push({ id: id, label: label, icon: entry.component || null, order: order, sequence: sequence });
        sequence += 1;
      }
      panelMetadata.sort(function (a, b) { return a.order - b.order || a.sequence - b.sequence; });
      for (let i = 0; i < mainEntries.length; i += 1) {
        const entry = mainEntries[i];
        const options = entry && entry.options ? entry.options : null;
        const key = options ? options.key : undefined;
        if (typeof key !== 'string' || key === CONVERSATION || metadata.has(key)) continue;
        metadata.set(key, { label: resolveLabel(options.label) || key, icon: null });
      }
    } catch (error) {
      // A broken third-party registry entry must not take down the bar.
    }
    return { metadata: metadata, panelMetadata: panelMetadata };
  }

  return {
    subscribe: subscribe,
    getSnapshot: getSnapshot,
    isTabRunning: isTabRunning,
    start: start,
    stop: stop,
    chooseTab: chooseTab,
    closeTab: closeTab,
    reorderTab: reorderTab,
    closeOtherTabs: closeOtherTabsFor,
    closeRightTabs: closeRightTabsFor,
    hasClosedTab: hasClosedTab,
    reopenClosedTab: reopenClosedTab,
    openNativeAction: openNativeAction,
    loadNativeShells: loadNativeShells,
    getCatalog: getCatalog
  };
}

/** Subscribe to one keyed slot channel without caring whether it exists. */
function listenKeyed(slots, key, listener) {
  if (!slots || typeof slots.subscribe !== 'function') return function () {};
  try {
    const off = slots.subscribe(key, listener);
    return typeof off === 'function' ? off : function () {};
  } catch (error) {
    return function () {};
  }
}