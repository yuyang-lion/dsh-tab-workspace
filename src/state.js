/**
 * Pure tab state and persistence helpers. No DOM, React, or DSH imports live here,
 * so the behaviour can be unit-tested directly in Node.
 */

export const CONVERSATION = 'conversation';
export const STORAGE_KEY = 'dsh.tabworkspace.v1';
export const MAX_TABS = 40;
export const GRACE_MS = 2500;

/**
 * A panel id is a non-empty string other than the pinned conversation key.
 * @param {unknown} value
 * @returns {value is string}
 */
export function isPanelId(value) {
  return typeof value === 'string' && value.length > 0 && value !== CONVERSATION;
}

/**
 * Normalize an untrusted tab list: the pinned conversation tab always comes
 * first, duplicates and invalid entries are dropped, and the stored tail is
 * capped to keep a corrupted or old storage value bounded.
 * @param {unknown} value
 * @param {number} [maxTabs]
 * @returns {string[]}
 */
export function normalizeTabs(value, maxTabs = MAX_TABS) {
  const limit = Number.isFinite(maxTabs) && maxTabs > 0 ? Math.floor(maxTabs) : MAX_TABS;
  const out = [CONVERSATION];
  if (!Array.isArray(value)) return out;
  for (let i = 0; i < value.length; i += 1) {
    const id = value[i];
    if (!isPanelId(id) || out.indexOf(id) !== -1) continue;
    if (out.length >= limit) break;
    out.push(id);
  }
  return out;
}

/**
 * Parse a localStorage value (JSON string or already-parsed object) into a
 * safe state. Invalid JSON, shapes, ids, or an active id outside the list all
 * fall back to conservative defaults instead of throwing.
 * @param {unknown} raw
 * @returns {{ tabs: string[], active: string }}
 */
export function parseStored(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch (error) { value = null; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { tabs: [CONVERSATION], active: CONVERSATION };
  }
  const tabs = normalizeTabs(value.tabs);
  const active = typeof value.active === 'string' && tabs.indexOf(value.active) !== -1
    ? value.active
    : CONVERSATION;
  return { tabs, active };
}

/**
 * Serialize only the portable state shape: panel ids and the active id.
 * @param {readonly string[]} tabs
 * @param {string} active
 * @returns {string}
 */
export function serializeState(tabs, active) {
  const safeTabs = normalizeTabs(tabs);
  const safeActive = typeof active === 'string' && safeTabs.indexOf(active) !== -1
    ? active
    : CONVERSATION;
  return JSON.stringify({ tabs: safeTabs, active: safeActive });
}

/**
 * Add a panel id to the end of the tab list if it is not already there.
 * The runtime and the stored state share the same bound. When the bound is
 * reached, the oldest closable panel is evicted so the newly selected panel
 * is never missing from its own tab list (Chat stays pinned at index 0).
 * @param {readonly string[]} tabs
 * @param {unknown} id
 * @param {number} [maxTabs]
 * @returns {string[]}
 */
export function openPanel(tabs, id, maxTabs = MAX_TABS) {
  if (!isPanelId(id) || tabs.indexOf(id) !== -1) return tabs;
  const limit = Number.isFinite(maxTabs) && maxTabs > 1 ? Math.floor(maxTabs) : MAX_TABS;
  if (tabs.length < limit) return tabs.concat([id]);
  const newest = limit > 2 ? tabs.slice(1).slice(-(limit - 2)) : [];
  return [tabs[0]].concat(newest, [id]);
}

/**
 * Compute the state after closing one closable tab.
 * Returns null when the id is the pinned tab or is not open.
 * @param {readonly string[]} tabs
 * @param {string} active
 * @param {string} id
 * @returns {{ tabs: string[], active: string, select: string | null } | null}
 */
export function closePanel(tabs, active, id) {
  const index = tabs.indexOf(id);
  if (index <= 0) return null;
  const nextTabs = tabs.filter(function (item) { return item !== id; });
  if (active !== id) return { tabs: nextTabs, active, select: null };
  const nextActive = nextTabs[Math.min(index, nextTabs.length - 1)] || CONVERSATION;
  return { tabs: nextTabs, active: nextActive, select: nextActive };
}

/**
 * Remove tabs whose panel no longer has a registered main slot and make sure
 * the active id still exists in the list.
 * @param {readonly string[]} tabs
 * @param {string} active
 * @param {ReadonlySet<string>} liveIds
 * @returns {{ tabs: string[], active: string }}
 */
export function pruneToLive(tabs, active, liveIds) {
  const filtered = tabs.filter(function (id) {
    return id === CONVERSATION || (typeof id === 'string' && liveIds.has(id));
  });
  if (filtered.length === 0) filtered.push(CONVERSATION);
  return {
    tabs: filtered,
    active: filtered.indexOf(active) !== -1 ? active : CONVERSATION
  };
}

/**
 * The candidate whose selection should be restored after a page reload.
 * Restore only when the app started on the conversation and the saved tab is
 * still in the tab list; the caller also checks that the panel is registered.
 * @param {readonly string[]} tabs
 * @param {string} savedActive
 * @param {string} currentActive
 * @returns {string | null}
 */
export function resolveRestore(tabs, savedActive, currentActive) {
  if (currentActive !== CONVERSATION) return null;
  if (!isPanelId(savedActive) || tabs.indexOf(savedActive) === -1) return null;
  return savedActive;
}

/**
 * A slot list label may be a string or a thunk evaluated on each read so it
 * follows locale changes. Never let a third-party label thunk break the bar.
 * @param {unknown} raw
 * @returns {string}
 */
export function resolveLabel(raw) {
  try {
    const value = typeof raw === 'function' ? raw() : raw;
    return typeof value === 'string' && value.trim() ? value : '';
  } catch (error) {
    return '';
  }
}


/**
 * Move one closable tab relative to another tab (drag-to-reorder).
 * Chat stays pinned at index 0. Dropping on Chat always inserts directly after it.
 * Returns the original array when the move would not change anything.
 * @param {readonly string[]} tabs
 * @param {string} id
 * @param {string | null} targetId
 * @param {boolean} [after]
 * @returns {string[]}
 */
export function reorderTabs(tabs, id, targetId, after = false) {
  if (id === CONVERSATION || tabs.indexOf(id) <= 0) return tabs.slice();
  if (id === targetId) return tabs.slice();
  if (targetId !== null && targetId !== CONVERSATION && tabs.indexOf(targetId) === -1) return tabs.slice();
  const rest = tabs.filter(function (item) { return item !== id; });
  let insertAt;
  if (targetId === null) insertAt = rest.length;
  else if (targetId === CONVERSATION) insertAt = 1;
  else {
    const targetIndex = rest.indexOf(targetId);
    insertAt = targetIndex + (after ? 1 : 0);
    if (insertAt < 1) insertAt = 1;
  }
  rest.splice(insertAt, 0, id);
  if (rest.length === tabs.length && rest.every(function (item, index) { return item === tabs[index]; })) return tabs.slice();
  return rest;
}

/**
 * Close every closable panel tab except the tab the user invoked the action on.
 * The pinned Chat tab always stays. Returns null when there is nothing to close.
 * @param {readonly string[]} tabs
 * @param {string} active
 * @param {string} id
 * @returns {{ tabs: string[], active: string, select: string | null, closed: string[] } | null}
 */
export function closeOtherTabs(tabs, active, id) {
  const index = tabs.indexOf(id);
  if (index === -1) return null;
  const closed = tabs.filter(function (item, i) { return i > 0 && item !== id; });
  if (closed.length === 0) return null;
  const tabsOut = id === CONVERSATION ? [CONVERSATION] : [CONVERSATION, id];
  const nextActive = id === CONVERSATION ? CONVERSATION : id;
  return {
    tabs: tabsOut,
    active: nextActive,
    select: active === nextActive ? null : nextActive,
    closed: closed
  };
}

/**
 * Close every closable tab to the right of the supplied tab.
 * Returns null when there is nothing to close.
 * @param {readonly string[]} tabs
 * @param {string} active
 * @param {string} id
 * @returns {{ tabs: string[], active: string, select: string | null, closed: string[] } | null}
 */
export function closeTabsToRight(tabs, active, id) {
  const index = tabs.indexOf(id);
  if (index === -1) return null;
  const closed = tabs.slice(index + 1).filter(function (item) { return item !== CONVERSATION; });
  if (closed.length === 0) return null;
  const tabsOut = tabs.slice(0, index + 1);
  const activeClosed = closed.indexOf(active) !== -1;
  const nextActive = activeClosed ? id : active;
  return {
    tabs: tabsOut,
    active: nextActive,
    select: activeClosed ? id : null,
    closed: closed
  };
}
