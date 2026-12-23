/**
 * Host companion for the DSH Tab Workspace handoff-to-another-agent client flow.
 *
 * The new session keeps an unset title so DSH can own and continuously update
 * it with context summaries. DSH's automatic first attempt can fail quietly and
 * leave the raw fallback text in place, so this route exposes the title
 * service's explicit `refresh()` retry to the local client plugin. A refresh is
 * skipped when the title already has a provider source or when the user has
 * explicitly renamed the session.
 */

export const inject = ['webServer', 'sessionTitle', 'sessions']

const TITLE_PATH = '/api/dsh-tab-workspace/handoff-title-refresh'
const ACTION_HEADER = 'x-dsh-tab-workspace-action'
const MAX_BODY_BYTES = 8 * 1024
const REFRESH_TIMEOUT_MS = 20000

class RequestError extends Error {
  constructor(status, code) {
    super(code)
    this.status = status
    this.code = code
  }
}

function sendJson(res, status, value) {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(value))
}

function assertOwner(peer) {
  if (peer?.principal?.kind !== 'owner') throw new RequestError(403, 'owner_required')
}

function assertPluginRequest(req) {
  if (req.headers[ACTION_HEADER] !== 'refresh-title') throw new RequestError(403, 'plugin_header_required')
}

async function readJson(req) {
  const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
  if (essence !== 'application/json') throw new RequestError(415, 'json_required')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, 'body_too_large')
    chunks.push(bytes)
  }
  let value
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new RequestError(400, 'invalid_json') }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'object_required')
  return value
}

function readSessionId(body) {
  const sessionId = body.sessionId
  if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 256) throw new RequestError(400, 'session_id_required')
  return sessionId
}

function titleState(snapshot) {
  return {
    title: typeof snapshot?.title === 'string' ? snapshot.title : '',
    source: typeof snapshot?.source?.kind === 'string' ? snapshot.source.kind : '',
  }
}

/** Refresh one live session's title through DSH's own summary provider. */
async function refreshTitle(ctx, sessionId) {
  const session = ctx.sessions.get(sessionId)
  if (session === undefined) throw new RequestError(404, 'session_not_found')
  const before = ctx.sessionTitle.get(session)
  // Automatic summaries may already have landed; respect them and any manual rename.
  if (before !== undefined && before.source.kind !== 'fallback') {
    return { ...titleState(before), skipped: true }
  }
  const controller = new AbortController()
  const timeout = setTimeout(function () { controller.abort(new Error('title refresh timed out')) }, REFRESH_TIMEOUT_MS)
  try {
    const snapshot = await ctx.sessionTitle.refresh(session, controller.signal)
    const state = titleState(snapshot)
    if (state.source === 'fallback') throw new RequestError(503, 'summary_not_ready')
    return { ...state, skipped: false }
  } catch (error) {
    if (error instanceof RequestError) throw error
    if (controller.signal.aborted) throw new RequestError(504, 'summary_timed_out')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export function apply(ctx) {
  ctx.effect(function () {
    return ctx.webServer.register({
      kind: 'exact',
      path: TITLE_PATH,
      auth: 'required',
      handler: async function (req, res, peer) {
        try {
          assertOwner(peer)
          assertPluginRequest(req)
          if (req.method !== 'POST') {
            res.setHeader('allow', 'POST')
            sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
            return
          }
          const body = await readJson(req)
          const sessionId = readSessionId(body)
          const state = await refreshTitle(ctx, sessionId)
          sendJson(res, 200, { ok: true, ...state })
        } catch (error) {
          if (error instanceof RequestError) {
            sendJson(res, error.status, { ok: false, code: error.code })
            return
          }
          ctx.logger?.warn?.('[dsh-tab-workspace] handoff summary title refresh failed', error)
          sendJson(res, 502, { ok: false, code: 'title_refresh_failed' })
        }
      },
    })
  }, 'dsh-tab-workspace: handoff summary title refresh endpoint')
}
