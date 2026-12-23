import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { HANDOFF_ICON, HANDOFF_TRIGGER } from '../src/handoff/icon.js'

const root = new URL('../', import.meta.url)
const css = readFileSync(new URL('src/handoff/styles.css', root), 'utf8')
const clientSource = readFileSync(new URL('src/handoff/client.jsx', root), 'utf8')

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(css)
  assert.ok(match, 'missing CSS rule ' + selector)
  return match[1]
}

test('handoff glyph matches the approved 16×16 redraw geometry', () => {
  assert.equal(HANDOFF_ICON.size, 16)
  assert.equal(HANDOFF_ICON.viewBox, '0 0 16 16')
  assert.equal(HANDOFF_ICON.strokeWidth, 1.5)
  // Top arrow points right; bottom arrow is its exact horizontal mirror around x=8.
  assert.equal(HANDOFF_ICON.path, 'M 2.75 4.5 H 13.25 M 11 2.25 L 13.25 4.5 L 11 6.75 M 13.25 11.5 H 2.75 M 5 9.25 L 2.75 11.5 L 5 13.75')
  assert.equal(HANDOFF_TRIGGER.hitWidth, 32)
  assert.equal(HANDOFF_TRIGGER.hitHeight, 30)
  assert.equal(HANDOFF_TRIGGER.color, '#2e5bc2')
  assert.deepEqual(HANDOFF_TRIGGER.unreadDot, { size: 4, color: '#4c8bf5' })
  assert.match(clientSource, /import \{ HANDOFF_ICON \} from '\.\/icon\.js'/)
  assert.match(clientSource, /width=\{HANDOFF_ICON\.size\} height=\{HANDOFF_ICON\.size\} viewBox=\{HANDOFF_ICON\.viewBox\}/)
  assert.match(clientSource, /d=\{HANDOFF_ICON\.path\}/)
  assert.match(clientSource, /strokeWidth=\{HANDOFF_ICON\.strokeWidth\}/)
})

test('trigger keeps its transparent 32×30 hit area at the approved position', () => {
  const base = rule('.aph-trigger')
  assert.match(base, /position: absolute; top: 43px; right: 24px;/)
  assert.match(base, /width: 32px; height: 30px;/)
  assert.match(base, /border: 0;/)
  assert.match(base, /border-radius: 8px;/)
  assert.match(base, /background: transparent;/)
  assert.match(base, /box-shadow: none;/)
  assert.match(base, /color: #2e5bc2;/)
  assert.doesNotMatch(base, /#eef3ff|#c6d8fc|1px solid/)
  assert.doesNotMatch(css, /#eef3ff|#c6d8fc/i)
  assert.match(rule('.aph-trigger:hover'), /background: var\(--dsw-alias-interactive-bg-hover, rgba\(0, 0, 0, 0\.055\)\)/)
  assert.doesNotMatch(rule('.aph-trigger:hover'), /border|outline|box-shadow/)
  assert.match(rule('.aph-trigger:active'), /rgba\(0, 0, 0, 0\.09\)/)
  assert.match(rule('.aph-trigger:active'), /color: #1f49a8;/)
})

test('focus ring is keyboard-only and unread dot is optional and smaller', () => {
  const focus = rule('.aph-trigger:focus-visible')
  assert.match(focus, /outline: 2px solid var\(--dsw-alias-border-selected, #4c8bf5\);/)
  assert.match(focus, /outline-offset: 0;/)
  assert.doesNotMatch(clientSource, /\.aph-trigger:focus\s*\{/)
  assert.match(clientSource, /unread = false/)
  assert.match(clientSource, /\{unread \? <span className="aph-trigger-dot" aria-hidden="true" \/> : null\}/)
  const dot = rule('.aph-trigger-dot')
  assert.match(dot, /position: absolute; top: 5px; right: 6px; width: 4px; height: 4px;/)
  assert.match(dot, /border-radius: 50%; background: #4c8bf5;/)
})
