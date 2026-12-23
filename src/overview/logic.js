/** Pure cross-context overview helpers shared by the UI and Node tests. */

export const OVERVIEW_FILTERS = ['all', 'terminal', 'browser', 'panel'];
export const OVERVIEW_ITEM_KINDS = ['terminal', 'browser', 'panel'];

/** Case/width-insensitive query normalization; never mutates the user's input. */
export function normalizeOverviewQuery(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function textIncludes(value, needle) {
  return String(value == null ? '' : value).toLowerCase().includes(needle);
}

/** Counts over every available tag, independent of the current search or filter. */
export function overviewTypeCounts(contexts) {
  const counts = { all: 0, terminal: 0, browser: 0, panel: 0 };
  for (const context of Array.isArray(contexts) ? contexts : []) {
    for (const item of Array.isArray(context && context.items) ? context.items : []) {
      if (!item || OVERVIEW_ITEM_KINDS.indexOf(item.kind) === -1) continue;
      counts.all += 1; counts[item.kind] += 1;
    }
  }
  return counts;
}

function itemMatchesQuery(item, needle, context) {
  return [item && item.label, item && item.kind, item && item.typeLabel, context && context.title, context && context.badge]
    .some(function (value) { return textIncludes(value, needle); });
}

function contextMatchesQuery(context, needle) {
  return [context && context.title, context && context.badge].some(function (value) { return textIncludes(value, needle); });
}

/**
 * Filter and search read-only overview groups. The source contexts are never
 * modified. Groups keep recency order; items keep their original tab order.
 * Returns { groups, matchCount, contextCount, totalCount, typeCounts }.
 */
export function filterOverview(contexts, options) {
  const source = (Array.isArray(contexts) ? contexts : []).slice();
  const query = normalizeOverviewQuery(options && options.query);
  const filter = OVERVIEW_FILTERS.indexOf(options && options.filter) === -1 ? 'all' : options.filter;
  const needle = query;
  const groups = [];
  let matchCount = 0;
  for (const context of source) {
    if (!context || !Array.isArray(context.items)) continue;
    const typed = context.items.filter(function (item) { return item && (filter === 'all' || item.kind === filter); });
    if (typed.length === 0) continue;
    const contextHit = needle.length > 0 && contextMatchesQuery(context, needle);
    const items = needle.length === 0 || contextHit
      ? typed
      : typed.filter(function (item) { return itemMatchesQuery(item, needle, context); });
    if (items.length === 0) continue;
    const matched = needle.length > 0 && !contextHit;
    groups.push({
      key: context.key,
      kind: context.kind,
      id: context.id,
      title: context.title,
      badge: context.badge,
      active: context.active === true,
      lastSeen: typeof context.lastSeen === 'number' ? context.lastSeen : 0,
      workspaceLabel: typeof context.workspaceLabel === 'string' ? context.workspaceLabel : '',
      updatedAt: typeof context.updatedAt === 'number' && Number.isFinite(context.updatedAt) ? context.updatedAt : 0,
      items: items,
      count: items.length,
      matched: matched,
      total: typed.length,
    });
    matchCount += items.length;
  }
  return {
    groups: groups,
    matchCount: matchCount,
    contextCount: groups.length,
    totalCount: overviewTypeCounts(source).all,
    typeCounts: overviewTypeCounts(source),
  };
}

/** A stable flat order for keyboard selection across all visible groups. */
export function flattenOverviewItems(groups) {
  const flat = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    for (const item of Array.isArray(group && group.items) ? group.items : []) {
      flat.push({ id: item.id, selectionKey: group.key + '::' + item.id, contextKey: group.key, item: item, context: group });
    }
  }
  return flat;
}

/** Keep the previous selection when it is still visible, else select the first result. */
export function reconcileOverviewSelection(flat, selectedId) {
  if (!Array.isArray(flat) || flat.length === 0) return null;
  if (selectedId && flat.some(function (entry) { return entry.selectionKey === selectedId; })) return selectedId;
  return flat[0].selectionKey;
}

/** Move the highlighted row by delta, wrapping at both ends. */
export function moveOverviewSelection(flat, selectedId, delta) {
  if (!Array.isArray(flat) || flat.length === 0) return null;
  let index = flat.findIndex(function (entry) { return entry.selectionKey === selectedId; });
  if (index < 0) index = 0;
  const step = typeof delta === 'number' && Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return flat[(index + step + flat.length) % flat.length].selectionKey;
}

/** Append one terminal output chunk to a cached screen buffer for preview only. */
export function appendTerminalOutput(text, chunk, maxChars) {
  const limit = Number.isInteger(maxChars) && maxChars > 0 ? maxChars : 24000;
  const merged = stripTerminalAnsi(String(text == null ? '' : text)) + stripTerminalAnsi(String(chunk == null ? '' : chunk));
  const out = [];
  for (const ch of merged) {
    const code = ch.charCodeAt(0);
    if (ch === '\u0008') { if (out.length > 0 && out[out.length - 1] !== '\n') out.pop(); continue; }
    if ((code < 32 && ch !== '\n' && ch !== '\t') || code === 127) continue;
    out.push(ch);
  }
  const clean = out.join('');
  return clean.length > limit ? clean.slice(-limit) : clean;
}

// CSI / OSC escape sequences emitted by terminal emulators, including title changes.
const ANSI_CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const ANSI_OSC = /\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g;

/** Strip terminal control sequences so a cached screen can be shown as plain text. */
export function stripTerminalAnsi(text) {
  return String(text == null ? '' : text)
    .replace(ANSI_OSC, '')
    .replace(ANSI_CSI, '')
    .replace(/\u001b[@-_]/g, '')
    .replace(/\r\n?/g, '\n');
}

/** Keep the tail of a terminal snapshot, bounded in both lines and columns. */
export function terminalPreviewLines(text, options) {
  const maxLines = options && Number.isInteger(options.maxLines) && options.maxLines > 0 ? options.maxLines : 6;
  const maxCols = options && Number.isInteger(options.maxCols) && options.maxCols > 0 ? options.maxCols : 120;
  const raw = stripTerminalAnsi(text).split('\n').map(function (line) { return line.replace(/[ \t]+$/g, ''); });
  const compact = [];
  for (const line of raw) {
    if (line === '' && compact.length > 0 && compact[compact.length - 1] === '') continue;
    compact.push(line);
  }
  while (compact.length > 0 && compact[0] === '') compact.shift();
  while (compact.length > 0 && compact[compact.length - 1] === '') compact.pop();
  return compact.slice(-maxLines).map(function (line) {
    return line.length > maxCols ? line.slice(0, maxCols - 1) + '…' : line;
  });
}
