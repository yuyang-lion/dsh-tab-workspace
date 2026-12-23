import assert from 'node:assert/strict'
import test from 'node:test'
import { Readable } from 'node:stream'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, ROUTES } from '../index.js'
import { createHandoffLedger } from '../handoff-ledger.js'
import { parseReturnSource, RETURN_SOURCE_KIND } from '../src/handoff/return-logic.js'

const OWNER = { principal: { kind: 'owner' } }

function makeHostSession(id, cwd) {
  const session = {
    id, header: { id, cwd }, events: [], prompts: 0,
    append(type, data, options) {
      const event = { type, data, ...(options || {}), seq: session.events.length, time: 1000 }
      session.events.push(event)
      return event
    },
    prompt() { session.prompts += 1; throw new Error('delivery must not prompt the original agent') },
  }
  return session
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tabw-return-host-'))
  let idCounter = 0
  const clock = { value: 5000 }
  const ledger = createHandoffLedger({ filePath: join(dir, 'handoffs.json'), now: () => (++clock.value), newId: () => 'h-' + (++idCounter) })
  const source = makeHostSession('source-1', '/work/source')
  const target = makeHostSession('target-1', '/work/target')
  const routes = new Map(); const flushed = []; const resolveCalls = []; const repoCalls = []; const warnings = []
  const live = new Map([['target-1', target]])
  const ctx = {
    webServer: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } },
    sessions: {
      get(id) { return live.get(id) },
      flush(session) { flushed.push(session.id); return Promise.resolve() },
    },
    sessionController: {
      async resolveAgent(id) {
        resolveCalls.push(id)
        if (id === 'source-1') return { agent: { session: source } }
        return { error: { code: 'session/not-found' } }
      },
    },
    sessionTitle: {
      get(session) { return { title: session.id === 'source-1' ? '交接评审：回传闭环' : '回传摘要与 PR 验证', source: { kind: 'provider' } } },
      async refresh() { throw new Error('unused') },
    },
    effect(fn) { return fn() },
    logger: { warn(...args) { warnings.push(args) } },
  }
  apply(ctx, {
    ledger, now: () => clock.value,
    repoFacts: async (cwd) => { repoCalls.push(cwd); return { cwd, head: 'ca3afb4', changes: [{ status: 'M', path: 'src/a.js' }] } },
  })
  return { dir, ledger, source, target, routes, flushed, resolveCalls, repoCalls, warnings, clock, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

async function call(routes, path, { method = 'POST', action = 'read-handoff', body, peer = OWNER, headers = {} } = {}) {
  const route = routes.get(path)
  assert.ok(route, 'route registered: ' + path)
  const req = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))])
  req.method = method
  req.headers = { ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), 'x-dsh-tab-workspace-action': action, ...headers }
  req.url = path
  const result = { status: 0, headers: {}, body: undefined, writableEnded: false }
  const res = {
    set statusCode(value) { result.status = value }, get statusCode() { return result.status },
    setHeader(name, value) { result.headers[name.toLowerCase()] = value },
    end(text) { result.body = JSON.parse(text); result.writableEnded = true },
  }
  await route.handler(req, res, peer)
  return result
}

function query(path, sessionId) {
  const req = Readable.from([]); req.method = 'GET'; req.headers = { 'x-dsh-tab-workspace-action': 'read-handoff' }; req.url = path + '?sessionId=' + encodeURIComponent(sessionId)
  return req
}

async function readLedger(routes, sessionId) {
  const route = routes.get(ROUTES.ledger)
  const req = query(ROUTES.ledger, sessionId)
  const result = { status: 0, headers: {}, body: undefined, writableEnded: false }
  const res = { set statusCode(v) { result.status = v }, get statusCode() { return result.status }, setHeader(k, v) { result.headers[k.toLowerCase()] = v }, end(t) { result.body = JSON.parse(t); result.writableEnded = true } }
  await route.handler(req, res, OWNER)
  return result
}

test('host registers all five routes under exact owner-authenticated paths', (t) => {
  const s = setup(); t.after(s.cleanup)
  assert.deepEqual(Array.from(s.routes.keys()).sort(), [ROUTES.handoffReturn, ROUTES.ledger, ROUTES.link, ROUTES.returnAction, ROUTES.titleRefresh].sort())
  for (const route of s.routes.values()) { assert.equal(route.kind, 'exact'); assert.equal(route.auth, 'required') }
})

test('link, read, deliver, read again and act form one append-only return flow', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const linked = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: { sourceSessionId: 'source-1', targetSessionId: 'target-1', mode: 'full' } })
  assert.equal(linked.status, 200); assert.equal(linked.body.ok, true); assert.equal(linked.body.handoff.id, 'h-1'); assert.equal(linked.body.handoff.mode, 'full')
  const handoffId = linked.body.handoff.id
  const before = await readLedger(s.routes, 'target-1')
  assert.equal(before.status, 200); assert.equal(before.body.handoffs.length, 1); assert.equal(before.body.returns.length, 0)

  const summary = '已完成交接续做，结果如下：\n\n- 合并后的交接均已验证通过\n- 自动化测试 74 / 74 通过'
  const delivered = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId, summary, attachments: { keyResults: true, filesAndCommits: true, fullRecord: false } } })
  assert.equal(delivered.status, 200); assert.equal(delivered.body.ok, true); assert.equal(delivered.body.alreadyReturned, false)
  const record = delivered.body.return
  assert.equal(record.status, 'delivered'); assert.equal(record.summary, summary); assert.equal(record.seq, 0)
  assert.deepEqual(s.repoCalls, ['/work/target'])
  assert.deepEqual(s.resolveCalls, ['source-1'], 'a cold original session is resolved without prompting')
  assert.deepEqual(s.flushed, ['source-1'])
  assert.equal(s.source.prompts, 0, 'delivery never prompts the original agent')
  assert.equal(s.target.prompts, 0)
  assert.equal(s.source.events.length, 1)
  const event = s.source.events[0]
  assert.equal(event.type, 'user/message'); assert.equal(event.surfaceOp, 'append'); assert.equal(event.data.role, 'user'); assert.equal(event.data.source.kind, RETURN_SOURCE_KIND)
  assert.equal(event.data.source.form, 'relay'); assert.equal(event.data.id, record.messageId)
  assert.match(event.data.content[0].text, /自动化测试 74 \/ 74 通过/); assert.match(event.data.content[0].text, /HEAD ca3afb4/); assert.match(event.data.content[0].text, /来自「回传摘要与 PR 验证」/)
  const parsed = parseReturnSource(event.data.source)
  assert.equal(parsed.returnId, record.id); assert.equal(parsed.fromSessionId, 'target-1'); assert.equal(parsed.toSessionId, 'source-1'); assert.equal(parsed.fromTitle, '回传摘要与 PR 验证')
  assert.equal(s.ledger.getHandoff(handoffId).returnId, record.id)
  assert.equal(s.ledger.getReturn(record.id).status, 'delivered')

  const afterSource = await readLedger(s.routes, 'source-1')
  assert.equal(afterSource.body.handoffs.length, 1); assert.equal(afterSource.body.returns.length, 1); assert.equal(afterSource.body.returns[0].id, record.id)

  const replay = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId, summary: 'second summary', attachments: {} } })
  assert.equal(replay.status, 200); assert.equal(replay.body.alreadyReturned, true); assert.equal(replay.body.return.id, record.id); assert.equal(replay.body.return.summary, summary)
  assert.equal(s.source.events.length, 1, 'a replay appends no second message')

  const kept = await call(s.routes, ROUTES.returnAction, { action: 'return-action', body: { returnId: record.id, action: 'keep' } })
  assert.equal(kept.status, 200); assert.equal(kept.body.return.status, 'kept')
  const continued = await call(s.routes, ROUTES.returnAction, { action: 'return-action', body: { returnId: record.id, action: 'continue' } })
  assert.equal(continued.status, 200); assert.equal(continued.body.return.status, 'continued'); assert.equal(typeof continued.body.return.continuedAt, 'number')
  assert.equal(s.source.prompts, 0, 'the host action route only records the choice; the explicit client follow-up sends the prompt')
})

test('delivery without filesAndCommits skips git lookup and still appends a source-authored summary', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const linked = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: { sourceSessionId: 'source-1', targetSessionId: 'target-1', mode: 'latest' } })
  const handoffId = linked.body.handoff.id
  const delivered = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId, summary: '只附关键结果', attachments: { keyResults: true, filesAndCommits: false, fullRecord: true } } })
  assert.equal(delivered.status, 200); assert.deepEqual(s.repoCalls, [])
  const source = delivered.body.return.attachments
  assert.equal(source.keyResults, true); assert.equal(source.filesAndCommits, false); assert.equal(source.fullRecord, true); assert.equal(source.repo, undefined)
  const content = s.source.events[0].data.content[0].text
  assert.match(content, /完整对话记录：接手会话「回传摘要与 PR 验证」（会话 ID：target-1）/); assert.doesNotMatch(content, /文件与提交/)
})

test('host routes reject non-owners, plugin-header mismatch, wrong methods and malformed bodies', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const noOwner = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: { sourceSessionId: 's', targetSessionId: 't', mode: 'latest' }, peer: { principal: { kind: 'guest' } } })
  assert.equal(noOwner.status, 403); assert.equal(noOwner.body.code, 'owner_required')
  const wrongHeader = await call(s.routes, ROUTES.link, { action: 'read-handoff', body: { sourceSessionId: 's', targetSessionId: 't', mode: 'latest' } })
  assert.equal(wrongHeader.status, 403); assert.equal(wrongHeader.body.code, 'plugin_header_required')
  const wrongMethod = await call(s.routes, ROUTES.handoffReturn, { method: 'GET', action: 'deliver-return', body: undefined })
  assert.equal(wrongMethod.status, 405); assert.equal(wrongMethod.headers.allow, 'POST')
  const wrongContentType = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: '{}', headers: { 'content-type': 'text/plain' } })
  assert.equal(wrongContentType.status, 415); assert.equal(wrongContentType.body.code, 'json_required')
  const invalid = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: '{not json' })
  assert.equal(invalid.status, 400); assert.equal(invalid.body.code, 'invalid_json')
  const missing = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId: 'missing', summary: 'x', attachments: {} } })
  assert.equal(missing.status, 404); assert.equal(missing.body.code, 'handoff_not_found')
  const tooLarge = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: { sourceSessionId: 's', targetSessionId: 't', mode: 'latest', pad: 'x'.repeat(9000) } })
  assert.equal(tooLarge.status, 413); assert.equal(tooLarge.body.code, 'body_too_large')
})

test('return draft validation is enforced at the route and never appends invalid messages', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const linked = await call(s.routes, ROUTES.link, { action: 'record-handoff', body: { sourceSessionId: 'source-1', targetSessionId: 'target-1', mode: 'latest' } })
  const handoffId = linked.body.handoff.id
  const empty = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId, summary: '   ', attachments: {} } })
  assert.equal(empty.status, 400); assert.equal(empty.body.code, 'summary_required')
  const long = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId, summary: 'x'.repeat(12001), attachments: {} } })
  assert.equal(long.status, 400); assert.equal(long.body.code, 'summary_too_long')
  const badAttach = await call(s.routes, ROUTES.handoffReturn, { action: 'deliver-return', body: { handoffId, summary: 'ok', attachments: [] } })
  assert.equal(badAttach.status, 400); assert.equal(badAttach.body.code, 'invalid_attachments')
  assert.equal(s.source.events.length, 0)
  const badAction = await call(s.routes, ROUTES.returnAction, { action: 'return-action', body: { returnId: 'r', action: 'nope' } })
  assert.equal(badAction.status, 400); assert.equal(badAction.body.code, 'invalid_action')
})
