/**
 * Pure context-scoped tab state. No React, DOM or DSH imports live here.
 *
 * A context is one left-sidebar menu panel or one specific conversation.
 * Its layout contains only child tabs; the root anchor ("base") is implicit.
 * Native terminal/browser children are runtime-only and never serialized.
 */

export const STORAGE_KEY = 'dsh.tabworkspace.contexts.v1';
export const LEGACY_STORAGE_KEY = 'dsh.tabworkspace.v1';
export const BASE_TAB = 'base';
export const MAX_CHILDREN = 12;
export const MAX_PERSISTED_CONTEXTS = 64;
export const MAX_LIVE_NATIVE = 6;
export const MAX_CLOSED_PER_CONTEXT = 25;
export const MAX_ID_LENGTH = 512;
export const GRACE_MS = 2500;

export function isValidId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

export function conversationKey(sessionId) {
  return isValidId(sessionId) ? 'conversation:' + sessionId : null;
}

export function panelKey(panelId) {
  return isValidId(panelId) ? 'panel:' + panelId : null;
}

export function parseContextKey(key) {
  if (typeof key !== 'string' || key.length > MAX_ID_LENGTH + 16) return null;
  if (key.indexOf('conversation:') === 0) {
    const id = key.slice('conversation:'.length);
    return isValidId(id) ? { kind: 'conversation', id: id } : null;
  }
  if (key.indexOf('panel:') === 0) {
    const id = key.slice('panel:'.length);
    return isValidId(id) ? { kind: 'panel', id: id } : null;
  }
  return null;
}

export function panelTabId(panelId) {
  return isValidId(panelId) ? 'panel:' + panelId : null;
}

export function emptyLayout() { return { children: [], active: BASE_TAB }; }

export function createWorkspaceState() {
  return { contexts: {}, activeContextKey: null, clock: 0 };
}

export function getLayout(state, key) {
  return state && state.contexts && Object.prototype.hasOwnProperty.call(state.contexts, key)
    ? state.contexts[key]
    : emptyLayout();
}

function hasOwn(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }

function nextClock(state) { return (state.clock || 0) + 1; }

function putLayout(state, key, layout) {
  const seen = nextClock(state);
  const contexts = Object.assign({}, state.contexts);
  contexts[key] = { children: layout.children.slice(), active: layout.active, seen: seen };
  return Object.assign({}, state, { contexts: contexts, clock: seen });
}

/** Ensure a root-only layout exists and make it the most recently used context. */
export function ensureContext(state, key) {
  if (!parseContextKey(key)) return state;
  const existing = hasOwn(state.contexts, key) ? state.contexts[key] : emptyLayout();
  return putLayout(state, key, existing);
}

/** Explicit left-navigation activation. Re-clicking the same context returns to its root. */
export function activateContext(state, key, options = {}) {
  if (!parseContextKey(key)) return state;
  const same = state.activeContextKey === key;
  const withContext = ensureContext(state, key);
  const layout = withContext.contexts[key];
  let active = layout.active;
  if (same && options.resetIfSame !== false) active = BASE_TAB;
  if (active !== BASE_TAB && !layout.children.some(function (child) { return child.id === active; })) active = BASE_TAB;
  const next = active === layout.active && !same ? withContext : putLayout(withContext, key, { children: layout.children, active: active });
  return Object.assign({}, next, { activeContextKey: key });
}

export function setActiveContextKey(state, key) {
  return parseContextKey(key) ? Object.assign({}, state, { activeContextKey: key }) : state;
}

/** Activate a child (or base) within one context. */
export function setActiveTab(state, key, id) {
  if (!hasOwn(state.contexts, key)) return state;
  const layout = state.contexts[key];
  if (id !== BASE_TAB && !layout.children.some(function (child) { return child.id === id; })) return state;
  if (layout.active === id) return state;
  return putLayout(state, key, { children: layout.children, active: id });
}

function normalizeChild(tab) {
  if (!tab || typeof tab !== 'object') return null;
  if (tab.kind === 'panel') {
    if (!isValidId(tab.panelId)) return null;
    return { id: panelTabId(tab.panelId), kind: 'panel', panelId: tab.panelId };
  }
  if (tab.kind === 'terminal' || tab.kind === 'browser') {
    if (!isValidId(tab.id)) return null;
    const child = { id: tab.id, kind: tab.kind };
    if (isValidId(tab.sessionId)) child.sessionId = tab.sessionId;
    return child;
  }
  return null;
}

/** Append one child to a context, unless it is a duplicate/over capacity. */
export function addChild(state, key, tab) {
  if (!hasOwn(state.contexts, key)) return { state: state, added: false, reason: 'no-context' };
  const child = normalizeChild(tab);
  if (!child) return { state: state, added: false, reason: 'invalid' };
  const layout = state.contexts[key];
  if (child.kind === 'panel') {
    const existing = layout.children.find(function (item) { return item.kind === 'panel' && item.panelId === child.panelId; });
    if (existing) return { state: setActiveTab(state, key, existing.id), added: false, reason: 'exists', id: existing.id };
  }
  if (layout.children.some(function (item) { return item.id === child.id; })) return { state: state, added: false, reason: 'duplicate' };
  if (layout.children.length >= MAX_CHILDREN) return { state: state, added: false, reason: 'limit' };
  const next = putLayout(state, key, { children: layout.children.concat([child]), active: child.id });
  return { state: next, added: true, id: child.id };
}

/** Close one child. Returns null when the id is not a closable child of this context. */
export function closeChild(state, key, id) {
  if (id === BASE_TAB || !hasOwn(state.contexts, key)) return null;
  const layout = state.contexts[key];
  const index = layout.children.findIndex(function (item) { return item.id === id; });
  if (index === -1) return null;
  const closed = layout.children[index];
  const children = layout.children.filter(function (item) { return item.id !== id; });
  let active = layout.active;
  if (active === id) {
    // The right neighbour slides into this index; otherwise choose the left neighbour; then the root.
    active = index < children.length ? children[index].id : (index > 0 ? children[index - 1].id : BASE_TAB);
  }
  const next = putLayout(state, key, { children: children, active: active });
  return { state: next, closed: closed, active: active };
}

export function closeOtherChildren(state, key, targetId) {
  if (!hasOwn(state.contexts, key)) return null;
  const layout = state.contexts[key];
  if (targetId !== BASE_TAB && !layout.children.some(function (item) { return item.id === targetId; })) return null;
  const closed = layout.children.filter(function (item) { return item.id !== targetId; });
  if (closed.length === 0) return null;
  const children = targetId === BASE_TAB ? [] : layout.children.filter(function (item) { return item.id === targetId; });
  const next = putLayout(state, key, { children: children, active: targetId });
  return { state: next, closed: closed, active: targetId };
}

export function closeRightChildren(state, key, targetId) {
  if (!hasOwn(state.contexts, key)) return null;
  const layout = state.contexts[key];
  const index = targetId === BASE_TAB ? -1 : layout.children.findIndex(function (item) { return item.id === targetId; });
  if (targetId !== BASE_TAB && index === -1) return null;
  const closed = layout.children.slice(index + 1);
  if (closed.length === 0) return null;
  const children = layout.children.slice(0, index + 1);
  const closedIds = new Set(closed.map(function (item) { return item.id; }));
  const active = closedIds.has(layout.active) ? targetId : layout.active;
  const next = putLayout(state, key, { children: children, active: active });
  return { state: next, closed: closed, active: active };
}

/** Reorder children only; the root stays before every child. */
export function reorderChildren(state, key, movingId, targetId, after) {
  if (!hasOwn(state.contexts, key)) return state;
  const layout = state.contexts[key];
  if (movingId === BASE_TAB || movingId === targetId) return state;
  if (!layout.children.some(function (item) { return item.id === movingId; })) return state;
  if (targetId !== BASE_TAB && !layout.children.some(function (item) { return item.id === targetId; })) return state;
  const remaining = layout.children.filter(function (item) { return item.id !== movingId; });
  let insertAt;
  if (targetId === BASE_TAB || targetId === null || targetId === undefined) insertAt = 0;
  else {
    const targetIndex = remaining.findIndex(function (item) { return item.id === targetId; });
    insertAt = targetIndex + (after ? 1 : 0);
    if (insertAt < 0) insertAt = 0;
  }
  remaining.splice(insertAt, 0, layout.children.find(function (item) { return item.id === movingId; }));
  if (remaining.every(function (item, index) { return item.id === layout.children[index].id; })) return state;
  return putLayout(state, key, { children: remaining, active: layout.active });
}

/** Prune panel children whose host main entries vanished, keeping native children untouched. */
export function prunePanels(state, livePanelIds) {
  let changed = false;
  const contexts = Object.assign({}, state.contexts);
  Object.keys(state.contexts).forEach(function (key) {
    const layout = state.contexts[key];
    const children = layout.children.filter(function (child) { return child.kind !== 'panel' || livePanelIds.has(child.panelId); });
    if (children.length === layout.children.length) return;
    changed = true;
    let active = layout.active;
    if (active !== BASE_TAB && !children.some(function (child) { return child.id === active; })) active = BASE_TAB;
    contexts[key] = { children: children, active: active, seen: layout.seen };
  });
  return { state: changed ? Object.assign({}, state, { contexts: contexts }) : state, changed: changed };
}

/** Strip runtime-only data and write only the documented schema 1 fields. */
export function serializeWorkspace(state) {
  const keys = Object.keys(state.contexts)
    .filter(function (key) { return state.contexts[key].children.some(function (child) { return child.kind === 'panel'; }); })
    .sort(function (a, b) { return (state.contexts[b].seen || 0) - (state.contexts[a].seen || 0); })
    .slice(0, MAX_PERSISTED_CONTEXTS);
  const contexts = {};
  keys.forEach(function (key) {
    const layout = state.contexts[key];
    const tabs = layout.children.filter(function (child) { return child.kind === 'panel'; })
      .slice(0, MAX_CHILDREN)
      .map(function (child) { return { id: child.id, kind: 'panel', panelId: child.panelId }; });
    if (tabs.length === 0) return;
    const active = layout.active !== BASE_TAB && tabs.some(function (child) { return child.id === layout.active; }) ? layout.active : BASE_TAB;
    contexts[key] = { tabs: tabs, active: active };
  });
  return JSON.stringify({
    schema: 1,
    lastContext: parseContextKey(state.activeContextKey) ? state.activeContextKey : null,
    contexts: contexts
  });
}

/** Parse untrusted storage. Unknown/ future schema is treated as an empty layout. */
export function parseStoredWorkspace(raw) {
  let value = raw;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch (error) { return createWorkspaceState(); } }
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schema !== 1) return createWorkspaceState();
  const source = value.contexts;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return createWorkspaceState();
  const contexts = {};
  let clock = 0;
  Object.keys(source).slice(0, MAX_PERSISTED_CONTEXTS * 2).forEach(function (key) {
    if (!parseContextKey(key)) return;
    const layout = source[key];
    if (!layout || typeof layout !== 'object' || Array.isArray(layout) || !Array.isArray(layout.tabs)) return;
    const children = [];
    const seenPanels = new Set();
    layout.tabs.forEach(function (tab) {
      if (children.length >= MAX_CHILDREN || !tab || typeof tab !== 'object' || tab.kind !== 'panel' || !isValidId(tab.panelId)) return;
      if (seenPanels.has(tab.panelId)) return;
      seenPanels.add(tab.panelId);
      children.push({ id: panelTabId(tab.panelId), kind: 'panel', panelId: tab.panelId });
    });
    if (children.length === 0) return;
    let active = BASE_TAB;
    if (layout.active === BASE_TAB || (typeof layout.active === 'string' && children.some(function (child) { return child.id === layout.active; }))) active = layout.active;
    if (typeof active !== 'string') active = BASE_TAB;
    clock += 1;
    contexts[key] = { children: children, active: active, seen: clock };
  });
  const lastContext = typeof value.lastContext === 'string' && parseContextKey(value.lastContext) ? value.lastContext : null;
  return { contexts: contexts, activeContextKey: lastContext, clock: clock };
}

/** Resolve a slot label that may be a thunk; a broken third-party label falls back to empty. */
export function resolveLabel(raw) {
  try { const value = typeof raw === 'function' ? raw() : raw; return typeof value === 'string' && value.trim() ? value : ''; } catch (error) { return ''; }
}

export function isValidTabKind(kind) { return kind === 'panel' || kind === 'terminal' || kind === 'browser'; }
