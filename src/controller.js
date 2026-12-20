/**
 * Runtime controller: owns tab state for one mounted DSH Client plugin,
 * mirrors DSH's active main-panel selection into a tab list, persists it,
 * and exposes an immutable snapshot to the React view.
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

  if (active !== CONVERSATION) {
    if (tabs.indexOf(active) === -1) tabs = openPanel(tabs, active);
  } else {
    restoreCandidate = resolveRestore(tabs, stored.active, active);
  }

  let snapshot = buildSnapshot();

  function buildSnapshot() {
    return Object.freeze({ tabs: tabs.slice(), active: active, revision: revision });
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
    try { storage.setItem(STORAGE_KEY, serializeState(tabs, active)); } catch (error) {}
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    listeners.add(listener);
    return function () { listeners.delete(listener); };
  }

  function getSnapshot() { return snapshot; }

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
      const pruned = pruneToLive(tabs, active, liveMainKeys());
      const changed = pruned.tabs.length !== tabs.length || pruned.active !== active;
      if (changed) {
        tabs = pruned.tabs;
        active = pruned.active;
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
    cleanups = [offLayout, offMain, offSidebar, offLocale];
    graceTimer = setTimeout(function () {
      graceTimer = 0;
      if (!stopped) syncRegistry();
    }, Math.max(0, graceMs + 60));
    tryRestore();
    return stop;
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    started = false;
    restoreCandidate = null;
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

  function closeTab(id) {
    const result = closePanel(tabs, active, id);
    if (!result) return;
    recordClosed([id]);
    tabs = result.tabs;
    active = result.active;
    persist();
    emit();
    if (result.select !== null) chooseTab(result.select);
  }

  function recordClosed(ids) {
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      if (!isPanelId(id)) continue;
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
    recordClosed(result.closed);
    tabs = result.tabs;
    active = result.active;
    persist();
    emit();
    if (result.select !== null) chooseTab(result.select);
    return true;
  }

  /** Close every closable tab to the right of the supplied tab. */
  function closeRightTabsFor(id) {
    const result = closeTabsToRight(tabs, active, id);
    if (!result) return false;
    recordClosed(result.closed);
    tabs = result.tabs;
    active = result.active;
    persist();
    emit();
    if (result.select !== null) chooseTab(result.select);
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
      if (!isPanelId(id) || tabs.indexOf(id) !== -1) continue;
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
    start: start,
    stop: stop,
    chooseTab: chooseTab,
    closeTab: closeTab,
    reorderTab: reorderTab,
    closeOtherTabs: closeOtherTabsFor,
    closeRightTabs: closeRightTabsFor,
    hasClosedTab: hasClosedTab,
    reopenClosedTab: reopenClosedTab,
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
