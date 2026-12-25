/**
 * Context-scoped workspace controller.
 *
 * Left-sidebar selection defines the active context (one menu panel or one
 * conversation). Each context owns its own children and active tab. The
 * controller coordinates logical state with DSH layout/session services and
 * keeps every host integration defensive: a missing service never breaks DSH.
 */
import {
  BASE_TAB, GRACE_MS, MAX_CHILDREN, MAX_CLOSED_PER_CONTEXT, MAX_LIVE_NATIVE,
  STORAGE_KEY, activateContext as activateContextInState, addChild, closeChild,
  closeOtherChildren, closeRightChildren, conversationKey, ensureContext,
  getLayout, panelKey, panelTabId, parseContextKey, parseStoredWorkspace,
  prunePanels, reorderChildren, resolveLabel, serializeWorkspace, setActiveContextKey,
  setActiveTab, isValidId, emptyLayout
} from './state.js';
import { createNativeTabsHost, isNativeTabId } from './native-tabs.js';
import { terminalPreviewLines } from './overview/logic.js';

function defaultStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch (error) { return null; }
}

function logWarn(message, error) {
  try { console.warn('[dsh-tab-workspace] ' + message, error === undefined ? '' : error); } catch (ignored) {}
}

function listen(source, listener) {
  if (!source || typeof source.subscribe !== 'function') return function () {};
  try { const off = source.subscribe(listener); return typeof off === 'function' ? off : function () {}; } catch (error) { return function () {}; }
}

function listenKeyed(slots, key, listener) {
  if (!slots || typeof slots.subscribe !== 'function') return function () {};
  try { const off = slots.subscribe(key, listener); return typeof off === 'function' ? off : function () {}; } catch (error) { return function () {}; }
}

function readService(ctx, name) {
  try { if (ctx && typeof ctx.get === 'function') { const value = ctx.get(name, false); if (value !== undefined && value !== null) return value; } } catch (error) {}
  try { return ctx ? ctx[name] : undefined; } catch (error) { return undefined; }
}

/** Read the current DSH main panel id: null means the Conversation root. */
function readHostPanelId(ctx) {
  try {
    const source = ctx && ctx.layout && ctx.layout.panelInfo;
    const value = source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : undefined;
    return value && value.activePanelId !== null && value.activePanelId !== undefined ? String(value.activePanelId) : null;
  } catch (error) { return null; }
}

/** Current session id from DSH public client state. */
function readActiveSessionId(ctx) {
  try {
    const current = ctx && ctx.uiSession && ctx.uiSession.adapter && ctx.uiSession.adapter.current;
    const value = current && typeof current.getSnapshot === 'function' ? current.getSnapshot() : undefined;
    if (value && typeof value.key === 'string' && value.key) return value.key;
  } catch (error) {}
  try {
    const sidebar = readService(ctx, 'sidebarRight');
    const mounted = sidebar && sidebar.mounted && typeof sidebar.mounted.getSnapshot === 'function' ? sidebar.mounted.getSnapshot() : undefined;
    if (typeof mounted === 'string' && mounted) return mounted;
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

function conversationTitle(ctx, sessionId) {
  try {
    const sessions = readService(ctx, 'sessions');
    const list = sessions && sessions.list && typeof sessions.list.getSnapshot === 'function' ? sessions.list.getSnapshot() : undefined;
    const row = list && list.byId ? list.byId[sessionId] : undefined;
    if (row && typeof row.displayTitle === 'string' && row.displayTitle.trim()) return row.displayTitle;
    return '';
  } catch (error) { return ''; }
}

/** Panel metadata exposed through DSH registry services; kept separate for snapshot reads. */
function getCatalogFor(ctx) {
  const metadata = new Map();
  const panelMetadata = [];
  try {
    const slots = ctx && ctx.slots;
    if (!slots || typeof slots.entriesOfSlot !== 'function') return { metadata: metadata, panelMetadata: panelMetadata };
    const mainEntries = slots.entriesOfSlot('main') || [];
    const live = new Set();
    for (let i = 0; i < mainEntries.length; i += 1) {
      const entry = mainEntries[i];
      const key = entry && entry.options ? entry.options.key : undefined;
      if (typeof key === 'string') live.add(key);
    }
    const sidebarEntries = slots.entriesOfSlot('sidebar.panellist') || [];
    let sequence = 0;
    for (let i = 0; i < sidebarEntries.length; i += 1) {
      const entry = sidebarEntries[i];
      const options = entry && entry.options ? entry.options : null;
      const rawId = options ? options.id : undefined;
      if (rawId === undefined || rawId === null) continue;
      const id = String(rawId);
      if (metadata.has(id) || !live.has(id)) continue;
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
      if (typeof key !== 'string' || metadata.has(key)) continue;
      metadata.set(key, { label: resolveLabel(options.label) || key, icon: null });
    }
  } catch (error) {}
  return { metadata: metadata, panelMetadata: panelMetadata };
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
    const defs = [{ kind: 'terminal', shortcutId: 'terminal.new' }, { kind: 'browser', shortcutId: 'browser.new' }];
    const result = [];
    for (let i = 0; i < defs.length; i += 1) {
      const def = defs[i];
      let definition;
      try { definition = typeof registry.get === 'function' ? registry.get(def.kind) : undefined; } catch (error) { definition = undefined; }
      const hasGuide = !!(definition && Array.isArray(definition.guide) && definition.guide.some(function (item) { return item && item.id === 'new'; }));
      if (!hasGuide) continue;
      const entry = Array.isArray(catalog) ? catalog.find(function (item) { return item && item.id === def.shortcutId; }) : undefined;
      const keys = entry && Array.isArray(entry.keys) ? entry.keys.filter(function (key) { return typeof key === 'string'; }) : [];
      result.push(Object.freeze({
        kind: def.kind, keys: Object.freeze(keys),
        aria: entry && typeof entry.aria === 'string' && entry.aria ? entry.aria : undefined,
        hasShellMenu: def.kind === 'terminal' && hasShells
      }));
    }
    return Object.freeze(result);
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
      const migrationRequired = (summary && summary.formatStatus === 'migration-required') || (childProjection && childProjection.state === 'migration-required');
      if (!external && !migrationRequired && visit(entry.id)) return true;
    }
    return false;
  }
  try { return visit(id); } catch (error) { return false; }
}

function readSessionStatusSource(ctx) {
  try { const nested = ctx && ctx.uiSession && ctx.uiSession.sessionStatus; if (nested) return nested; } catch (error) {}
  return readService(ctx, 'uiSession:sessionStatus') || readService(ctx, 'uiSession.sessionStatus');
}

function readConversationRunning(ctx) {
  try {
    const sessions = readService(ctx, 'sessions');
    const statusSource = readSessionStatusSource(ctx);
    if (!sessions || !statusSource || !sessions.list) return false;
    const list = typeof sessions.list.getSnapshot === 'function' ? sessions.list.getSnapshot() : undefined;
    const statuses = typeof statusSource.getSnapshot === 'function' ? statusSource.getSnapshot() : undefined;
    if (!list || !list.byId || !statuses) return false;
    const rows = Object.keys(list.byId).map(function (key) { return list.byId[key]; });
    const current = rows.find(function (row) { return row && row.retainedBy && (row.retainedBy.mainView || 0) > 0; });
    return current ? sessionTreeRunning(current.id, list, statuses) : false;
  } catch (error) { return false; }
}

export function createTabWorkspaceRuntime(ctx, options = {}) {
  const hasStorageOption = Object.prototype.hasOwnProperty.call(options, 'storage');
  const storage = hasStorageOption ? options.storage : defaultStorage();
  let rawStored = null;
  if (storage) { try { rawStored = storage.getItem(STORAGE_KEY); } catch (error) { rawStored = null; } }
  const loaded = parseStoredWorkspace(rawStored);
  const preferredContextKey = loaded.activeContextKey;
  let state = Object.assign({}, loaded, { activeContextKey: null });
  const graceMs = typeof options.graceMs === 'number' ? options.graceMs : GRACE_MS;
  const now = typeof options.now === 'function' ? options.now : function () { return Date.now(); };
  const doc = Object.prototype.hasOwnProperty.call(options, 'document') ? options.document : (typeof document !== 'undefined' ? document : null);
  let started = false;
  let stopped = false;
  let startedAt = now();
  let applyingHost = false;
  let pendingLeft = null;
  let leftTimer = 0;
  let hostPanelId = null;
  let hostSessionId = undefined;
  let nativeActions = readNativeActions(ctx);
  let nativeHost = null;
  let restoreCandidate = null;
  let statusSource = null;
  let stopStatusWatch = null;
  let cleanups = [];
  let graceTimer = 0;
  let highlightTimer = 0;
  const listeners = new Set();
  const closedByContext = new Map();
  let revision = 0;
  let snapshot = null;
  let overviewOpen = false;
  let overviewRevision = 0;
  let overviewSnapshot = null;
  let overviewDirty = true;
  let overviewNotifyTimer = 0;
  const overviewListeners = new Set();

  function getCatalog() { return getCatalogFor(ctx); }

  function countLiveNative() {
    let count = 0;
    Object.keys(state.contexts).forEach(function (key) {
      state.contexts[key].children.forEach(function (child) { if (child.kind === 'terminal' || child.kind === 'browser') count += 1; });
    });
    return count;
  }

  function clearLogicalSidebarMarkers() {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    try {
      const marked = Array.from(doc.querySelectorAll('[data-dsh-tabw-logical-root],[data-dsh-tabw-logical-inactive]'));
      marked.forEach(function (node) {
        node.removeAttribute('data-dsh-tabw-logical-root');
        node.removeAttribute('data-dsh-tabw-logical-inactive');
        if (node.tagName === 'BUTTON') node.removeAttribute('aria-current');
      });
    } catch (error) {}
  }

  // DSH paints the row matching layout.activePanelId. When a + panel child is shown inside
  // another context, keep the logical left context highlighted and suppress that child row.
  // This is limited to data markers/aria-current plus plugin-prefixed CSS; it restores on stop.
  function syncLogicalSidebarHighlight() {
    if (!started || stopped) return;
    clearLogicalSidebarMarkers();
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    try {
      const snap = snapshot || makeSnapshot(revision);
      const logicalPanelId = snap.contextKind === 'panel' ? snap.contextId : null;
      let wrongPanelId = null;
      if (snap.active !== BASE_TAB) {
        const child = snap.children.find(function (item) { return item.id === snap.active; });
        if (child && child.kind === 'panel') wrongPanelId = child.panelId;
      }
      if (!logicalPanelId && !wrongPanelId) return;
      const catalog = getCatalog();
      const idByLabel = new Map();
      catalog.panelMetadata.forEach(function (item) { if (!idByLabel.has(item.label)) idByLabel.set(item.label, item.id); });
      const buttons = Array.from(doc.querySelectorAll('button[aria-label]'));
      for (let i = 0; i < buttons.length; i += 1) {
        const button = buttons[i];
        if (typeof button.closest !== 'function') continue;
        if (button.closest('[data-dsh-tabw-bar],[data-dsh-tabw-header-actions],[data-dsh-tabw-picker],[role="treeitem"]')) continue;
        if (button.hasAttribute('aria-haspopup')) continue;
        const panelId = idByLabel.get(button.getAttribute('aria-label'));
        if (!panelId) continue;
        const parent = button.parentElement;
        if (logicalPanelId && panelId === logicalPanelId) {
          button.setAttribute('data-dsh-tabw-logical-root', 'true');
          button.setAttribute('aria-current', 'page');
          if (parent) parent.setAttribute('data-dsh-tabw-logical-root', 'true');
        } else if (wrongPanelId && panelId === wrongPanelId) {
          button.setAttribute('data-dsh-tabw-logical-inactive', 'true');
          button.removeAttribute('aria-current');
          if (parent) parent.setAttribute('data-dsh-tabw-logical-inactive', 'true');
        }
      }
    } catch (error) {}
  }

  function scheduleLogicalSidebarSync() {
    if (!doc || !started || stopped || highlightTimer) return;
    highlightTimer = setTimeout(function () { highlightTimer = 0; syncLogicalSidebarHighlight(); }, 0);
  }

  function makeSnapshot(rev) {
    const key = state.activeContextKey;
    const parsed = key ? parseContextKey(key) : null;
    const layout = key && parsed ? getLayout(state, key) : emptyLayout();
    let rootLabel = '';
    let rootIcon = null;
    if (parsed) {
      if (parsed.kind === 'conversation') rootLabel = conversationTitle(ctx, parsed.id) || '';
      else {
        const meta = getCatalog().metadata.get(parsed.id);
        rootLabel = meta ? meta.label : parsed.id;
        rootIcon = meta ? meta.icon : null;
      }
    }
    const overlayVisible = !!parsed && !(parsed.kind === 'conversation' && layout.active === BASE_TAB);
    return Object.freeze({
      revision: rev,
      activeContextKey: key || null,
      contextKind: parsed ? parsed.kind : null,
      contextId: parsed ? parsed.id : null,
      children: Object.freeze(layout.children.map(function (child) { return Object.freeze(Object.assign({}, child)); })),
      active: layout.active,
      rootLabel: rootLabel,
      rootIcon: rootIcon,
      overlayVisible: overlayVisible,
      overviewOpen: overviewOpen,
      nativeActions: nativeActions,
      maxChildren: MAX_CHILDREN,
      maxLiveNative: MAX_LIVE_NATIVE,
      liveNativeCount: countLiveNative()
    });
  }

  snapshot = makeSnapshot(0);

  function emit() {
    revision += 1;
    snapshot = makeSnapshot(revision);
    const current = Array.from(listeners);
    for (let i = 0; i < current.length; i += 1) { try { current[i](); } catch (error) {} }
    refreshOverviewNow();
    scheduleLogicalSidebarSync();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    listeners.add(listener);
    return function () { listeners.delete(listener); };
  }

  function getSnapshot() { return snapshot; }

  function persist() {
    if (!storage) return;
    try { storage.setItem(STORAGE_KEY, serializeWorkspace(state)); } catch (error) {}
  }

  function liveMainKeys() {
    const keys = new Set();
    let entries = [];
    try { entries = ctx && ctx.slots && typeof ctx.slots.entriesOfSlot === 'function' ? ctx.slots.entriesOfSlot('main') : []; } catch (error) { entries = []; }
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const key = entry && entry.options ? entry.options.key : undefined;
      if (typeof key === 'string') keys.add(key);
    }
    return keys;
  }

  function desiredTarget(key, tabId) {
    const layout = getLayout(state, key);
    const parsed = parseContextKey(key);
    if (!parsed) return null;
    const child = tabId !== BASE_TAB ? layout.children.find(function (item) { return item.id === tabId; }) : null;
    if (tabId !== BASE_TAB && !child) return null;
    let panelId = null;
    if (tabId !== BASE_TAB) panelId = child.kind === 'panel' ? child.panelId : child.id;
    else if (parsed.kind === 'panel') panelId = parsed.id;
    return { panelId: panelId, sessionId: parsed.kind === 'conversation' ? parsed.id : null };
  }

  function activateChatView() {
    if (!doc || typeof doc.querySelector !== 'function') return;
    const view = doc.defaultView;
    const tryClick = function () {
      try {
        const tabs = doc.querySelector('[data-conversation-tabs]');
        if (!tabs) return;
        const first = tabs.firstElementChild;
        if (first && first.getAttribute('role') === 'tab' && first.getAttribute('aria-selected') !== 'true' && typeof first.click === 'function') first.click();
      } catch (error) {}
    };
    if (view && typeof view.setTimeout === 'function') view.setTimeout(tryClick, 0); else tryClick();
  }

  function showTarget(key, tabId) {
    const target = desiredTarget(key, tabId);
    if (!target) return false;
    applyingHost = true;
    let ok = false;
    try {
      if (target.sessionId !== null) {
        const current = readActiveSessionId(ctx);
        if (current !== target.sessionId) {
          const workspace = readService(ctx, 'uiWorkspace');
          if (!workspace || typeof workspace.openSession !== 'function') return false;
          workspace.openSession(target.sessionId);
        }
      }
      if (target.panelId === null) {
        ctx.layout.selectPanel(null);
        activateChatView();
      } else {
        ctx.layout.selectPanel(target.panelId);
      }
      ok = true;
    } catch (error) {
      logWarn('could not show context target', error);
      ok = false;
    } finally {
      applyingHost = false;
      hostPanelId = readHostPanelId(ctx);
      hostSessionId = readActiveSessionId(ctx);
    }
    return ok;
  }

  function showActiveTargetSafe() {
    const key = state.activeContextKey;
    if (!key) return false;
    const layout = getLayout(state, key);
    if (showTarget(key, layout.active)) return true;
    if (layout.active !== BASE_TAB) {
      state = setActiveTab(state, key, BASE_TAB);
      persist(); emit();
      return showTarget(key, BASE_TAB);
    }
    return false;
  }

  function fallbackToBase(key) {
    state = setActiveTab(state, key, BASE_TAB);
    persist(); emit();
    return showTarget(key, BASE_TAB);
  }

  function getClosedStack(key) {
    const stack = closedByContext.get(key);
    return stack ? stack.slice() : [];
  }

  function hasClosedTab() {
    const key = state.activeContextKey;
    return !!key && getClosedStack(key).length > 0;
  }

  function recordClosed(key, closedTabs) {
    const stack = getClosedStack(key);
    for (let i = 0; i < closedTabs.length; i += 1) {
      const tab = closedTabs[i];
      if (!tab || tab.kind !== 'panel' || !isValidId(tab.panelId)) continue;
      const idx = stack.indexOf(tab.panelId); if (idx !== -1) stack.splice(idx, 1);
      stack.unshift(tab.panelId);
      while (stack.length > MAX_CLOSED_PER_CONTEXT) stack.pop();
      if (closedByContext.size > 128 && !closedByContext.has(key)) closedByContext.delete(closedByContext.keys().next().value);
    }
    closedByContext.set(key, stack);
  }

  function forgetClosed(key, panelId) {
    const stack = closedByContext.get(key); if (!stack) return;
    const idx = stack.indexOf(panelId); if (idx !== -1) stack.splice(idx, 1);
    if (stack.length === 0) closedByContext.delete(key);
  }

  function disposeChild(tab) {
    if (tab && (tab.kind === 'terminal' || tab.kind === 'browser') && nativeHost) { try { nativeHost.dispose(tab.id); } catch (error) {} }
  }

  function activateContextFromLeft(key) {
    if (!started || stopped || !parseContextKey(key)) return false;
    state = activateContextInState(state, key, { resetIfSame: true });
    let layout = getLayout(state, key);
    if (layout.active !== BASE_TAB && isNativeTabId(layout.active) && !(nativeHost && nativeHost.has(layout.active))) {
      state = setActiveTab(state, key, BASE_TAB);
      layout = getLayout(state, key);
    }
    persist(); emit();
    if (showTarget(key, layout.active)) return true;
    if (layout.active !== BASE_TAB) {
      state = setActiveTab(state, key, BASE_TAB);
      persist(); emit();
      showTarget(key, BASE_TAB);
    }
    return true;
  }

  function activateContextFromExternal(key) {
    if (!parseContextKey(key)) return;
    if (state.activeContextKey === key) {
      const layout = getLayout(state, key);
      if (layout.active !== BASE_TAB) {
        state = setActiveTab(state, key, BASE_TAB);
        persist(); emit();
      }
      return;
    }
    state = activateContextInState(state, key, { resetIfSame: true });
    applyRestoredCandidateForKey(key);
    persist(); emit();
    if (restoreCandidate) tryRestoreCandidate(); else showActiveTargetSafe();
  }

  function applyRestoredCandidateForKey(key) {
    const layout = getLayout(state, key);
    if (layout.active !== BASE_TAB && layout.children.some(function (child) { return child.id === layout.active; })) restoreCandidate = { contextKey: key, tabId: layout.active };
    else restoreCandidate = null;
  }

  function tryRestoreCandidate() {
    if (!restoreCandidate || stopped || applyingHost || !started) return;
    const candidate = restoreCandidate;
    if (state.activeContextKey !== candidate.contextKey) { restoreCandidate = null; return; }
    const layout = getLayout(state, candidate.contextKey);
    if (layout.active !== candidate.tabId) { restoreCandidate = null; return; }
    const child = layout.children.find(function (item) { return item.id === candidate.tabId; });
    if (!child) { restoreCandidate = null; return; }
    if (child.kind === 'panel' && !liveMainKeys().has(child.panelId)) return;
    restoreCandidate = null;
    if (!showTarget(candidate.contextKey, candidate.tabId)) {
      state = setActiveTab(state, candidate.contextKey, BASE_TAB);
      persist(); emit();
    } else emit();
  }

  function onHostObserved() {
    hostPanelId = readHostPanelId(ctx);
    hostSessionId = readActiveSessionId(ctx);
    if (!started || stopped || applyingHost || pendingLeft) return;
    if (!state.activeContextKey) {
      const nextKey = hostPanelId !== null ? panelKey(hostPanelId) : (hostSessionId ? conversationKey(hostSessionId) : null);
      if (!nextKey) return;
      let next = ensureContext(state, nextKey);
      next = setActiveContextKey(next, nextKey);
      state = next;
      applyRestoredCandidateForKey(nextKey);
      emit();
      if (restoreCandidate) tryRestoreCandidate();
      return;
    }
    const key = state.activeContextKey;
    const layout = getLayout(state, key);
    const parsed = parseContextKey(key);
    if (!parsed) return;
    const desired = desiredTarget(key, layout.active);
    if (!desired) return;
    const matchesPanel = hostPanelId === desired.panelId;
    const matchesSession = desired.sessionId === null || hostSessionId === desired.sessionId;
    if (matchesPanel && matchesSession) return;
    if (hostPanelId !== null) {
      const child = layout.children.find(function (item) { return item.kind === 'panel' && item.panelId === hostPanelId; });
      if (child) {
        if (child.id !== layout.active) { state = setActiveTab(state, key, child.id); persist(); emit(); }
        return;
      }
      activateContextFromExternal(panelKey(hostPanelId));
      return;
    }
    if (hostSessionId && parsed.kind === 'conversation' && hostSessionId === parsed.id) {
      if (layout.active !== BASE_TAB) { state = setActiveTab(state, key, BASE_TAB); persist(); emit(); }
      return;
    }
    if (hostSessionId) activateContextFromExternal(conversationKey(hostSessionId));
  }

  function queueLeftNavigation(key) {
    if (!started || stopped || !parseContextKey(key)) return;
    pendingLeft = key;
    if (leftTimer) clearTimeout(leftTimer);
    leftTimer = setTimeout(function () {
      leftTimer = 0;
      const nextKey = pendingLeft; pendingLeft = null;
      if (!nextKey || stopped || !started) return;
      hostPanelId = readHostPanelId(ctx); hostSessionId = readActiveSessionId(ctx);
      activateContextFromLeft(nextKey);
    }, 0);
  }

  function detectLeftNavigation(event) {
    const target = event && event.target;
    if (!target || typeof target.closest !== 'function') return null;
    if (target.closest('[data-dsh-tabw-bar],[data-dsh-tabw-header-actions],[data-dsh-tabw-picker]')) return null;
    if (event.type === 'keydown') {
      if (event.key !== 'Enter' && event.key !== ' ') return null;
      const row = target.closest('[data-row-key^="session:"]');
      if (!row || row !== target) return null;
      const sid = row.getAttribute('data-row-key').slice('session:'.length);
      return sid ? conversationKey(sid) : null;
    }
    if (event.type !== 'click') return null;
    if (typeof event.button === 'number' && event.button !== 0) return null;
    const row = target.closest('[data-row-key^="session:"]');
    if (row) {
      if (target.closest('button')) return null;
      const sid = row.getAttribute('data-row-key').slice('session:'.length);
      return sid ? conversationKey(sid) : null;
    }
    const button = target.closest('button[aria-label]');
    if (!button || button.hasAttribute('aria-haspopup') || button.closest('[role="treeitem"]')) return null;
    const label = button.getAttribute('aria-label');
    const found = getCatalog().panelMetadata.find(function (item) { return item.label === label; });
    return found ? panelKey(found.id) : null;
  }

  function installLeftCapture() {
    if (!doc || typeof doc.addEventListener !== 'function') return function () {};
    const onClick = function (event) { const key = detectLeftNavigation(event); if (key) queueLeftNavigation(key); };
    const onKeyDown = function (event) { const key = detectLeftNavigation(event); if (key) queueLeftNavigation(key); };
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('keydown', onKeyDown, true);
    return function () {
      try { doc.removeEventListener('click', onClick, true); doc.removeEventListener('keydown', onKeyDown, true); } catch (error) {}
    };
  }

  function ensureNativeHost() {
    if (nativeHost) return nativeHost;
    nativeHost = createNativeTabsHost(ctx, {
      getSessionId: function () { return readActiveSessionId(ctx); },
      openFromContent: function (kind, childOptions) { return openNativeAction(kind, childOptions || {}); },
      closeTab: function (id) { closeTab(id); },
      onActivity: function () { scheduleOverviewRefresh(70); }
    });
    return nativeHost;
  }

  function openNativeAction(kind, actionOptions) {
    actionOptions = actionOptions || {};
    if (!started || stopped || (kind !== 'terminal' && kind !== 'browser')) return false;
    if (!nativeActions.some(function (action) { return action.kind === kind; })) return false;
    const key = state.activeContextKey; if (!key) return false;
    const layout = getLayout(state, key);
    if (layout.children.length >= MAX_CHILDREN || countLiveNative() >= MAX_LIVE_NATIVE) return false;
    const parsed = parseContextKey(key);
    const sessionId = parsed.kind === 'conversation' ? parsed.id : readActiveSessionId(ctx);
    if (!isValidId(sessionId)) return false;
    let created = null;
    try {
      if (kind === 'terminal' && typeof actionOptions.shellPath === 'string' && actionOptions.shellPath) {
        const terminals = readService(ctx, 'webTerminals');
        if (terminals && typeof terminals.selectShell === 'function') terminals.selectShell(actionOptions.shellPath);
      }
      created = ensureNativeHost().create(kind, { sessionId: sessionId, shellPath: actionOptions.shellPath, url: actionOptions.url });
    } catch (error) { logWarn('could not create native content', error); created = null; }
    if (!created || typeof created.id !== 'string' || !created.id) return false;
    const before = state;
    const added = addChild(state, key, { id: created.id, kind: kind, sessionId: sessionId });
    if (!added.added) {
      if (added.reason === 'exists') { return showTarget(key, added.id); }
      try { nativeHost.dispose(created.id); } catch (error) {}
      return false;
    }
    state = added.state;
    persist(); emit();
    const shown = showTarget(key, created.id);
    if (!shown) {
      state = before;
      try { nativeHost.dispose(created.id); } catch (error) {}
      persist(); emit();
      return false;
    }
    if (typeof actionOptions.replaceId === 'string' && actionOptions.replaceId !== created.id) closeTab(actionOptions.replaceId);
    return true;
  }

  function openPanelChild(panelId) {
    if (!started || stopped || !isValidId(panelId)) return false;
    const key = state.activeContextKey; if (!key) return false;
    const parsed = parseContextKey(key);
    if (parsed.kind === 'panel' && parsed.id === panelId) return false;
    if (!liveMainKeys().has(panelId)) return false;
    const before = state;
    const added = addChild(state, key, { kind: 'panel', panelId: panelId });
    if (!added.added && added.reason !== 'exists') return false;
    state = added.state;
    forgetClosed(key, panelId);
    persist(); emit();
    if (!showTarget(key, added.id)) {
      state = before;
      persist(); emit();
      return false;
    }
    return true;
  }

  function chooseTab(id) {
    if (!started || stopped) return false;
    const key = state.activeContextKey; if (!key) return false;
    const layout = getLayout(state, key);
    if (id !== BASE_TAB && !layout.children.some(function (item) { return item.id === id; })) return false;
    if (layout.active === id) return true;
    const before = state;
    state = setActiveTab(state, key, id);
    persist(); emit();
    if (!showTarget(key, id)) { state = before; persist(); emit(); return false; }
    return true;
  }

  function closeTab(id) {
    if (!started || stopped || id === BASE_TAB) return false;
    const key = state.activeContextKey; if (!key) return false;
    const result = closeChild(state, key, id);
    if (!result) return false;
    const before = state;
    const wasActive = getLayout(before, key).active === id;
    applyingHost = true;
    state = result.state;
    recordClosed(key, [result.closed]);
    disposeChild(result.closed);
    persist();
    applyingHost = false;
    emit();
    if (wasActive && !showTarget(key, result.active)) {
      fallbackToBase(key); return false;
    }
    return true;
  }

  function closeMany(result, key) {
    if (!result) return false;
    const before = state;
    const previousActive = getLayout(before, key).active;
    applyingHost = true;
    state = result.state;
    recordClosed(key, result.closed);
    result.closed.forEach(disposeChild);
    persist();
    applyingHost = false;
    emit();
    if (result.active !== previousActive && !showTarget(key, result.active)) { fallbackToBase(key); return false; }
    return true;
  }

  function closeOtherTabs(id) {
    if (!started || stopped) return false;
    const key = state.activeContextKey; if (!key) return false;
    return closeMany(closeOtherChildren(state, key, id), key);
  }

  function closeRightTabs(id) {
    if (!started || stopped) return false;
    const key = state.activeContextKey; if (!key) return false;
    return closeMany(closeRightChildren(state, key, id), key);
  }

  function reorderTab(id, targetId, after) {
    if (!started || stopped || id === BASE_TAB) return false;
    const key = state.activeContextKey; if (!key) return false;
    const next = reorderChildren(state, key, id, targetId, !!after);
    if (next === state) return false;
    state = next; persist(); emit(); return true;
  }

  function reopenClosedTab() {
    if (!started || stopped) return false;
    const key = state.activeContextKey; if (!key) return false;
    const stack = getClosedStack(key);
    while (stack.length > 0) {
      const panelId = stack.shift();
      closedByContext.set(key, stack);
      if (!isValidId(panelId) || !liveMainKeys().has(panelId)) continue;
      const parsed = parseContextKey(key);
      if (parsed.kind === 'panel' && parsed.id === panelId) continue;
      const before = state;
      const added = addChild(state, key, { kind: 'panel', panelId: panelId });
      if (!added.added && added.reason !== 'exists') { if (added.reason === 'limit') stack.unshift(panelId); continue; }
      state = added.state; persist(); emit();
      if (!showTarget(key, added.id)) { state = before; stack.unshift(panelId); closedByContext.set(key, stack); persist(); emit(); continue; }
      return true;
    }
    return false;
  }

  function loadNativeShells(signal) {
    try {
      const terminals = readService(ctx, 'webTerminals');
      const sessionId = readActiveSessionId(ctx);
      if (!terminals || typeof terminals.launchShells !== 'function' || !sessionId) return Promise.reject(new Error('DSH terminal shell menu is unavailable'));
      return Promise.resolve(terminals.launchShells(sessionId, signal));
    } catch (error) { return Promise.reject(error); }
  }

  function isTabRunning(id) {
    if (id !== BASE_TAB) return false;
    if (snapshot && snapshot.contextKind !== 'conversation') return false;
    return readConversationRunning(ctx);
  }

  function notifyOverviewListeners() {
    const current = Array.from(overviewListeners);
    for (let i = 0; i < current.length; i += 1) { try { current[i](); } catch (error) {} }
  }

  function refreshOverviewNow() {
    overviewDirty = true;
    if (overviewListeners.size > 0) notifyOverviewListeners();
  }

  function scheduleOverviewRefresh(delay) {
    if (!started || stopped || overviewNotifyTimer) return;
    overviewNotifyTimer = setTimeout(function () {
      overviewNotifyTimer = 0;
      if (!started || stopped) return;
      overviewDirty = true;
      if (overviewOpen) notifyOverviewListeners();
    }, typeof delay === 'number' ? delay : 70);
  }

  // Read-only projection: the overview never mutates tab ownership or order.
  function buildOverviewContexts() {
    const catalog = getCatalog();
    let list;
    try {
      const sessions = readService(ctx, 'sessions');
      list = sessions && sessions.list && typeof sessions.list.getSnapshot === 'function' ? sessions.list.getSnapshot() : undefined;
    } catch (error) { list = undefined; }
    const byId = list && list.byId ? list.byId : {};
    const keys = Object.keys(state.contexts).sort(function (a, b) {
      return (state.contexts[b].seen || 0) - (state.contexts[a].seen || 0);
    });
    const contexts = [];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const parsed = parseContextKey(key);
      if (!parsed) continue;
      const layout = state.contexts[key];
      if (!layout || layout.children.length === 0) continue;
      let title = '';
      let badge = '';
      let workspaceLabel = '';
      let updatedAt = 0;
      if (parsed.kind === 'conversation') {
        const summary = byId[parsed.id];
        if (!summary) continue;
        title = typeof summary.displayTitle === 'string' && summary.displayTitle.trim() ? summary.displayTitle.trim() : parsed.id;
        badge = 'conversation';
        if (typeof summary.cwd === 'string' && summary.cwd) {
          const parts = summary.cwd.split(/[\\/]/).filter(Boolean);
          workspaceLabel = parts.length > 0 ? parts[parts.length - 1] : '';
        }
        updatedAt = typeof summary.updatedAt === 'number' && Number.isFinite(summary.updatedAt) ? summary.updatedAt : 0;
      } else {
        const meta = catalog.metadata.get(parsed.id);
        if (!meta) continue;
        title = meta.label || parsed.id;
        badge = title;
      }
      const items = [];
      for (let j = 0; j < layout.children.length; j += 1) {
        const child = layout.children[j];
        if (child.kind === 'panel') {
          const meta = catalog.metadata.get(child.panelId);
          if (!meta) continue;
          const label = meta.label || child.panelId;
          items.push({
            id: child.id, tabId: child.id, kind: 'panel', label: label, running: false,
            preview: { kind: 'panel', label: label },
          });
          continue;
        }
        if (!nativeHost || !nativeHost.has(child.id)) continue;
        let preview;
        try { preview = nativeHost.preview(child.id); } catch (error) { preview = undefined; }
        if (!preview) continue;
        if (preview.kind === 'terminal') {
          items.push({
            id: child.id, tabId: child.id, kind: 'terminal', label: preview.title || '', running: preview.running === true,
            preview: {
              kind: 'terminal', title: preview.title || '', cwd: preview.cwd || '', running: preview.running === true,
              lines: terminalPreviewLines(preview.lines || '', { maxLines: 3, maxCols: 120 }),
            },
          });
        } else {
          items.push({
            id: child.id, tabId: child.id, kind: 'browser', label: preview.title || '', running: preview.running === true,
            preview: {
              kind: 'browser', title: preview.title || '', url: preview.url || '', running: preview.running === true,
              loading: preview.loading === true, issue: preview.issue || '',
            },
          });
        }
      }
      if (items.length === 0) continue;
      contexts.push({
        key: key, kind: parsed.kind, id: parsed.id, title: title, badge: badge,
        workspaceLabel: workspaceLabel, updatedAt: updatedAt,
        active: state.activeContextKey === key, lastSeen: layout.seen || 0, items: items,
      });
    }
    return contexts;
  }

  function getOverviewSnapshot() {
    if (!overviewDirty && overviewSnapshot) return overviewSnapshot;
    overviewRevision += 1;
    overviewSnapshot = Object.freeze({
      revision: overviewRevision,
      open: overviewOpen,
      activeContextKey: state.activeContextKey,
      contexts: Object.freeze(buildOverviewContexts()),
    });
    overviewDirty = false;
    return overviewSnapshot;
  }

  function subscribeOverview(listener) {
    if (typeof listener !== 'function') return function () {};
    overviewListeners.add(listener);
    return function () { overviewListeners.delete(listener); };
  }

  function openOverview() {
    if (!started || stopped || overviewOpen) return overviewOpen;
    overviewOpen = true;
    emit();
    return true;
  }

  function closeOverview() {
    if (!overviewOpen) return false;
    overviewOpen = false;
    emit();
    return true;
  }

  /** Explicit jump from the temporary overview: choose the tab and its context without touching others. */
  function jumpToOverviewItem(contextKey, tabId) {
    if (!started || stopped) return false;
    const parsed = parseContextKey(contextKey);
    if (!parsed || typeof tabId !== 'string' || tabId === BASE_TAB) return false;
    if (!Object.prototype.hasOwnProperty.call(state.contexts, contextKey)) return false;
    const layout = getLayout(state, contextKey);
    if (!layout.children.some(function (child) { return child.id === tabId; })) return false;
    if (isNativeTabId(tabId) && !(nativeHost && nativeHost.has(tabId))) return false;
    const before = state;
    let next = ensureContext(state, contextKey);
    next = setActiveTab(next, contextKey, tabId);
    next = setActiveContextKey(next, contextKey);
    state = next;
    persist(); emit();
    if (!showTarget(contextKey, tabId)) {
      state = before; persist(); emit();
      return false;
    }
    return true;
  }
  function syncCatalogChange() {
    if (stopped) return;
    if (restoreCandidate) tryRestoreCandidate();
    emit();
  }

  function mainOrCatalogChanged() {
    if (stopped) return;
    if (started && now() - startedAt > graceMs) {
      const previousKey = state.activeContextKey;
      const previousActive = previousKey ? getLayout(state, previousKey).active : null;
      const pruned = prunePanels(state, liveMainKeys());
      if (pruned.changed) {
        state = pruned.state; persist(); emit();
        if (!applyingHost && previousKey && previousActive !== getLayout(state, previousKey).active) showActiveTargetSafe();
        return;
      }
    }
    if (restoreCandidate) tryRestoreCandidate();
    emit();
  }

  function refreshNativeActions() {
    const next = readNativeActions(ctx);
    if (sameNativeActions(next, nativeActions)) return false;
    nativeActions = next;
    return true;
  }

  function nativeActionsChanged() {
    if (stopped) return;
    if (refreshNativeActions() && started) emit();
  }

  function sessionListChanged() {
    if (stopped) return;
    emit();
  }

  function bindSessionStatusSource() {
    const next = readSessionStatusSource(ctx) || null;
    if (next === statusSource) return;
    if (typeof stopStatusWatch === 'function') { try { stopStatusWatch(); } catch (error) {} }
    stopStatusWatch = null;
    statusSource = next;
    if (next) stopStatusWatch = listen(next, function () { if (started && !stopped) emit(); });
  }

  function refreshSessionStatusSource() {
    bindSessionStatusSource();
    if (started && !stopped) emit();
    return statusSource !== null;
  }

  function start() {
    if (started) return stop;
    started = true; stopped = false; startedAt = now();
    hostPanelId = readHostPanelId(ctx); hostSessionId = readActiveSessionId(ctx);
    let initialKey = null;
    if (hostPanelId !== null) initialKey = panelKey(hostPanelId);
    else if (hostSessionId) {
      initialKey = conversationKey(hostSessionId);
      if (preferredContextKey === initialKey) initialKey = preferredContextKey;
    }
    if (initialKey && parseContextKey(initialKey)) {
      let next = ensureContext(state, initialKey);
      next = setActiveContextKey(next, initialKey);
      const layout = getLayout(next, initialKey);
      if (layout.active !== BASE_TAB && !layout.children.some(function (child) { return child.id === layout.active; })) next = setActiveTab(next, initialKey, BASE_TAB);
      state = next;
      applyRestoredCandidateForKey(initialKey);
    }
    const offLayout = listen(ctx.layout && ctx.layout.panelInfo, onHostObserved);
    const offSession = listen(ctx.uiSession && ctx.uiSession.adapter && ctx.uiSession.adapter.current, onHostObserved);
    const offMain = listenKeyed(ctx.slots, 'main', mainOrCatalogChanged);
    const offSidebar = listenKeyed(ctx.slots, 'sidebar.panellist', syncCatalogChange);
    const offLocale = listen(ctx.locale, syncCatalogChange);
    const offSessions = listen(readService(ctx, 'sessions') && readService(ctx, 'sessions').list, sessionListChanged);
    bindSessionStatusSource();
    const offStatus = function () {
      if (typeof stopStatusWatch === 'function') { try { stopStatusWatch(); } catch (error) {} }
      stopStatusWatch = null; statusSource = null;
    };
    const offNativeTypes = listen(readService(ctx, 'sidebarRightTabs'), nativeActionsChanged);
    const shortcuts = readService(ctx, 'shortcuts');
    const offShortcuts = listen(shortcuts && shortcuts.catalog, nativeActionsChanged);
    const offCapture = installLeftCapture();
    cleanups = [offLayout, offSession, offMain, offSidebar, offLocale, offSessions, offStatus, offNativeTypes, offShortcuts, offCapture];
    graceTimer = setTimeout(function () { graceTimer = 0; if (!stopped) mainOrCatalogChanged(); }, Math.max(0, graceMs + 60));
    emit();
    if (restoreCandidate) tryRestoreCandidate();
    return stop;
  }

  function stop() {
    if (stopped) return;
    stopped = true; started = false;
    pendingLeft = null;
    if (leftTimer) { clearTimeout(leftTimer); leftTimer = 0; }
    if (graceTimer) { clearTimeout(graceTimer); graceTimer = 0; }
    if (highlightTimer) { clearTimeout(highlightTimer); highlightTimer = 0; }
    if (overviewNotifyTimer) { clearTimeout(overviewNotifyTimer); overviewNotifyTimer = 0; }
    overviewOpen = false; overviewListeners.clear(); overviewSnapshot = null; overviewDirty = true;
    clearLogicalSidebarMarkers();
    restoreCandidate = null;
    const current = cleanups; cleanups = [];
    for (let i = 0; i < current.length; i += 1) { try { current[i](); } catch (error) {} }
    if (nativeHost) { try { nativeHost.disposeAll(); } catch (error) {} nativeHost = null; }
    closedByContext.clear();
  }

  return {
    subscribe: subscribe, getSnapshot: getSnapshot, start: start, stop: stop,
    refreshSessionStatusSource: refreshSessionStatusSource,
    getCatalog: getCatalog, isTabRunning: isTabRunning,
    leftNav: function (key) {
      if (leftTimer) { clearTimeout(leftTimer); leftTimer = 0; }
      pendingLeft = null;
      hostPanelId = readHostPanelId(ctx); hostSessionId = readActiveSessionId(ctx);
      return activateContextFromLeft(key);
    },
    queueLeftNavigation: queueLeftNavigation,
    activateContext: activateContextFromLeft,
    chooseTab: chooseTab, closeTab: closeTab, closeOtherTabs: closeOtherTabs, closeRightTabs: closeRightTabs,
    reorderTab: reorderTab, reopenClosedTab: reopenClosedTab, hasClosedTab: hasClosedTab,
    openPanelChild: openPanelChild, openNativeAction: openNativeAction, loadNativeShells: loadNativeShells,
    openOverview: openOverview, closeOverview: closeOverview, isOverviewOpen: function () { return overviewOpen; },
    subscribeOverview: subscribeOverview, getOverviewSnapshot: getOverviewSnapshot, jumpToOverviewItem: jumpToOverviewItem
  };
}
