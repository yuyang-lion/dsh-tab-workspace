/**
 * Handoff glyph approved in Figma page "08 · 提案 · 交接图标精简" (v0.2).
 * Two symmetric arrows on a 16×16 grid: 1.5px round strokes, a 1px optical gap,
 * drawn in brand blue #2E5BC2 by the trigger. Kept as data so geometry and tests
 * share one source of truth; the host renders it as an inline currentColor SVG.
 */
export const HANDOFF_ICON = Object.freeze({
  size: 16,
  viewBox: '0 0 16 16',
  strokeWidth: 1.5,
  path: 'M 2.75 4.5 H 13.25 M 11 2.25 L 13.25 4.5 L 11 6.75 M 13.25 11.5 H 2.75 M 5 9.25 L 2.75 11.5 L 5 13.75',
})

/** Visual-only tokens for the borderless toolbar trigger. */
export const HANDOFF_TRIGGER = Object.freeze({
  hitWidth: 32,
  hitHeight: 30,
  radius: 8,
  color: '#2e5bc2',
  pressedColor: '#1f49a8',
  unreadDot: { size: 4, color: '#4c8bf5' },
})
