/**
 * Layout discovery for the bar. DSH's frame is a three-column CSS grid:
 * sidebar (column 1), main content (column 2), right bar (column 3).
 * We look for the documented content markers first, then fall back to the
 * grid placement. Callers must treat a null result as "do nothing".
 */

/**
 * Find the element whose box is the main content column.
 * @param {Element | null} frame
 * @param {Element | null} anchor The bar itself, excluded from the search.
 * @returns {Element | null}
 */
export function findContentColumn(frame, anchor) {
  if (!frame) return null;
  if (typeof frame.querySelector === 'function') {
    const panel = frame.querySelector('[data-global-panel]');
    if (panel && panel.parentElement && panel.parentElement !== frame) return panel.parentElement;
  }
  const view = frame.ownerDocument && frame.ownerDocument.defaultView
    ? frame.ownerDocument.defaultView
    : (typeof window !== 'undefined' ? window : null);
  if (!view) return null;
  const children = frame.children || [];
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if (child === anchor) continue;
    if (anchor && typeof child.contains === 'function' && child.contains(anchor)) continue;
    let style;
    try { style = view.getComputedStyle(child); } catch (error) { continue; }
    if (style.gridColumnStart === '2' && style.gridRowStart === '1') return child;
  }
  return null;
}

/**
 * The overlay layer lives directly in the root frame (sidebar, center, right).
 * @param {Element | null} bar
 * @returns {Element | null}
 */
export function frameOfBar(bar) {
  if (!bar || typeof bar.closest !== 'function') return null;
  const overlay = bar.closest('[data-shell-overlay]');
  return overlay ? overlay.parentElement : null;
}
