import assert from 'node:assert/strict'
import test from 'node:test'
import { Readable } from 'node:stream'
import { apply, inject } from '../index.js'

const OWNER = { principal: { kind: 'owner' } }
const ACTION_HEADERS = { 'content-type': 'application/json', 'x-dsh-tab-workspace-action': 'refresh-title' }

function setup(initialTitle, refresh) {
  const state = { title: initialTitle, refreshes: [] }
  const session = { id: 'session-1' }
  let route
  const ctx = {
    webServer: { register(value) { route = value; return () => {} } },
    sessions: { get(id) { return id === 'session-1' ? session : undefined } },
    sessionTitle: {
      get(target) { return target === session ? state.title : undefined },
      async refresh(target, signal) {
        state.refreshes.push({ target, signal })
        state.title = await refresh(target, signal)
        return state.title
      },
    },
    effect(fn) { return fn() },
    logger: { warn() {} },
  }
  apply(ctx, { ledger: { forSession() { return { handoffs: [], returns: [] }; } } })
  return { state, session, route }
}

async function call(route, { method = 'POST', headers = ACTION_HEADERS, body = { sessionId: 'session-1' }, peer = OWNER } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.headers = headers
  const result = { status: 0, headers: {}, body: undefined, writableEnded: false }
  const res = {
    set statusCode(value) { result.status = value },
    get statusCode() { return result.status },
    setHeader(name, value) { result.headers[name.toLowerCase()] = value },
    end(text) { result.body = JSON.parse(text); result.writableEnded = true },
  }
  await route.handler(req, res, peer)
  return result
}

test('host companion injects services and registers the title refresh route', () => {
  const { route } = setup(undefined, async () => ({ title: 'unused', source: { kind: 'provider' } }))
  assert.deepEqual(inject, ['webServer', 'sessionTitle', 'sessions', 'sessionController'])
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/api/dsh-tab-workspace/handoff-title-refresh')
  assert.equal(route.auth, 'required')
})

test('host title refresh replaces a fallback with the provider-generated summary', async () => {
  const summary = { title: '交接会话摘要标题', source: { kind: 'provider', provider: 'session-title-all-prompts-llm' } }
  const { state, session, route } = setup({ title: '你正在接手另一个', source: { kind: 'fallback' } }, async () => summary)
  const result = await call(route)
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, title: '交接会话摘要标题', source: 'provider', skipped: false })
  assert.equal(state.refreshes.length, 1)
  assert.equal(state.refreshes[0].target, session)
  assert.ok(state.refreshes[0].signal instanceof AbortSignal)
  assert.equal(state.refreshes[0].signal.aborted, false)
})

test('host title refresh respects an explicit user rename and existing provider titles', async () => {
  for (const source of ['user', 'provider']) {
    const { state, route } = setup({ title: '已有的标题', source: { kind: source } }, async () => { throw new Error('must not refresh') })
    const result = await call(route)
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, { ok: true, title: '已有的标题', source, skipped: true })
    assert.equal(state.refreshes.length, 0)
  }
})

test('host title refresh reports missing sessions, missing plugin header and unsupported methods', async () => {
  const { route } = setup({ title: 'fallback', source: { kind: 'fallback' } }, async () => ({ title: 'unused', source: { kind: 'provider' } }))
  const missing = await call(route, { body: { sessionId: 'session-unknown' } })
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.body, { ok: false, code: 'session_not_found' })

  const noHeader = await call(route, { headers: { 'content-type': 'application/json' } })
  assert.equal(noHeader.status, 403)
  assert.deepEqual(noHeader.body, { ok: false, code: 'plugin_header_required' })

  const get = await call(route, { method: 'GET', body: undefined })
  assert.equal(get.status, 405)
  assert.deepEqual(get.body, { ok: false, code: 'method_not_allowed' })
  assert.equal(get.headers.allow, 'POST')
})

test('host title refresh never reports the raw fallback as a summary', async () => {
  const fallback = { title: 'still raw fallback', source: { kind: 'fallback' } }
  const { route } = setup(fallback, async () => fallback)
  const result = await call(route)
  assert.equal(result.status, 503)
  assert.deepEqual(result.body, { ok: false, code: 'summary_not_ready' })
})
