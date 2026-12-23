import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandoffLedger, defaultHandoffLedgerPath, LedgerError } from '../handoff-ledger.js'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tabw-ledger-'))
  let counter = 0
  let clock = 1000
  const filePath = join(dir, 'handoffs.json')
  const ledger = createHandoffLedger({ filePath, now: () => (++clock), newId: () => 'id-' + (++counter) })
  return { dir, filePath, ledger, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('default handoff ledger path uses DSH_HOME/state or the home fallback', () => {
  assert.equal(defaultHandoffLedgerPath({ DSH_HOME: '/custom/dsh' }, '/home/u'), '/custom/dsh/state/dsh-tab-workspace/handoffs.json')
  assert.equal(defaultHandoffLedgerPath({}, '/home/u'), '/home/u/.dsh/state/dsh-tab-workspace/handoffs.json')
})

test('recordHandoff is persistent and idempotent for one target but refuses a second source', (t) => {
  const s = setup(); t.after(s.cleanup)
  const first = s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's2', mode: 'latest' })
  assert.equal(first.created, true); assert.equal(first.handoff.id, 'id-1'); assert.equal(first.handoff.returnId, null)
  const again = s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's2', mode: 'latest' })
  assert.equal(again.created, false); assert.equal(again.handoff.id, 'id-1')
  assert.throws(() => s.ledger.recordHandoff({ sourceSessionId: 'other', targetSessionId: 's2', mode: 'full' }), error => error.code === 'target_already_linked')
  assert.throws(() => s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's1', mode: 'latest' }), error => error.code === 'same_session')
  assert.throws(() => s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's3', mode: 'weird' }), error => error.code === 'invalid_mode')
  const reopened = createHandoffLedger({ filePath: s.filePath })
  assert.equal(reopened.findHandoffForTarget('s2').sourceSessionId, 's1')
  assert.equal(reopened.getHandoff('id-1').mode, 'latest')
})

test('deliverReturn records one return per handoff, persists it and rejects a replay', (t) => {
  const s = setup(); t.after(s.cleanup)
  const handoff = s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's2', mode: 'full' }).handoff
  const returnId = s.ledger.nextReturnId()
  const made = s.ledger.deliverReturn({
    id: returnId, handoffId: handoff.id, summary: '结果摘要', attachments: { keyResults: true, filesAndCommits: false, fullRecord: false },
    createdAt: 2000, deliveredAt: 2000, messageId: 'm1', seq: 7,
  })
  assert.equal(made.existing, false); assert.equal(made.return.status, 'delivered'); assert.equal(made.return.seq, 7)
  assert.equal(s.ledger.getHandoff(handoff.id).returnId, returnId)
  const replay = s.ledger.deliverReturn({ id: 'different', handoffId: handoff.id, summary: 'second attempt', attachments: {}, createdAt: 3000, deliveredAt: 3000, messageId: 'm2', seq: 8 })
  assert.equal(replay.existing, true); assert.equal(replay.return.id, returnId); assert.equal(replay.return.summary, '结果摘要')
  assert.equal(Object.keys(s.ledger.getState().returns).length, 1)
  assert.throws(() => s.ledger.deliverReturn({ handoffId: 'missing', summary: 'x' }), error => error.code === 'handoff_not_found')
})

test('return status keep/continue is durable, timestamped and idempotent', (t) => {
  const s = setup(); t.after(s.cleanup)
  const handoff = s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's2', mode: 'latest' }).handoff
  const id = s.ledger.nextReturnId()
  s.ledger.deliverReturn({ id, handoffId: handoff.id, summary: '摘要', attachments: {}, createdAt: 1, deliveredAt: 1, messageId: 'm', seq: 1 })
  const kept = s.ledger.setReturnStatus(id, 'kept')
  assert.equal(kept.status, 'kept'); assert.equal(typeof kept.keptAt, 'number')
  const continued = s.ledger.setReturnStatus(id, 'continued')
  assert.equal(continued.status, 'continued'); assert.equal(typeof continued.continuedAt, 'number')
  assert.equal(s.ledger.setReturnStatus(id, 'continued').status, 'continued')
  assert.throws(() => s.ledger.setReturnStatus(id, 'bogus'), error => error.code === 'invalid_action')
  assert.throws(() => s.ledger.setReturnStatus('missing', 'kept'), error => error.code === 'return_not_found')
  const reopened = createHandoffLedger({ filePath: s.filePath })
  assert.equal(reopened.getReturn(id).status, 'continued')
})

test('forSession returns the handoff and return views for both participating sessions', (t) => {
  const s = setup(); t.after(s.cleanup)
  const h = s.ledger.recordHandoff({ sourceSessionId: 's1', targetSessionId: 's2', mode: 'latest' }).handoff
  const id = s.ledger.nextReturnId()
  s.ledger.deliverReturn({ id, handoffId: h.id, summary: '摘要', attachments: {}, createdAt: 1, deliveredAt: 1, messageId: 'm', seq: 1 })
  for (const sid of ['s1', 's2']) {
    const view = s.ledger.forSession(sid)
    assert.equal(view.handoffs.length, 1); assert.equal(view.returns.length, 1); assert.equal(view.returns[0].id, id)
  }
  assert.deepEqual(s.ledger.forSession('other'), { handoffs: [], returns: [] })
  assert.equal(s.ledger.forSession('').handoffs.length, 0)
})

test('corrupt or foreign ledger files are ignored and a failed write is reported without corrupting state', (t) => {
  const s = setup(); t.after(s.cleanup)
  writeFileSync(s.filePath, '{not json', 'utf8')
  const recovered = createHandoffLedger({ filePath: s.filePath })
  assert.deepEqual(recovered.getState(), { version: 1, handoffs: {}, returns: {} })
  writeFileSync(s.filePath, JSON.stringify({ version: 99, handoffs: { x: {} } }), 'utf8')
  assert.deepEqual(createHandoffLedger({ filePath: s.filePath }).getState(), { version: 1, handoffs: {}, returns: {} })
  // A directory in place of the target file makes the atomic rename fail.
  const fake = join(s.dir, 'dir-as-file'); writeFileSync(join(s.dir, 'placeholder'), 'x')
  const blocker = createHandoffLedger({ filePath: join(s.dir, 'placeholder', 'ledger.json') })
  assert.throws(() => blocker.recordHandoff({ sourceSessionId: 'a', targetSessionId: 'b', mode: 'latest' }), error => error instanceof LedgerError && error.code === 'ledger_write_failed' && error.status === 503)
  assert.deepEqual(blocker.getState().handoffs, {})
})
