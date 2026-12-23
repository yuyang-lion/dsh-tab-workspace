/**
 * Host companion for the DSH Tab Workspace handoff flows.
 *
 * - handoff-title-refresh: retry DSH's own summary title for a new handoff session.
 * - handoff-ledger: read the handoff links and return state for one session.
 * - handoff-link: record the source -> recipient link after a handoff starts.
 * - handoff-return: append a source-attributed return summary to the original session.
 * - handoff-return-action: persist the person's keep/continue choice on that return.
 *
 * The return bridge appends one ordinary user-role message with a distinct
 * source kind. It never creates a turn, never queues a prompt and never wakes
 * the original agent; only the explicit continue button sends a follow-up.
 */
import { randomUUID } from 'node:crypto'
import { createHandoffLedger, LedgerError } from './handoff-ledger.js'
import { collectRepoFacts } from './handoff-repo.js'
import {
  buildReturnContent, buildReturnSource, normalizeReturnAttachments, validateReturnDraft,
} from './src/handoff/return-logic.js'

export const inject = ['webServer', 'sessionTitle', 'sessions', 'sessionController']

const API_PREFIX = '/api/dsh-tab-workspace/'
export const ROUTES = Object.freeze({
  ledger: API_PREFIX + 'handoff-ledger',
  link: API_PREFIX + 'handoff-link',
  handoffReturn: API_PREFIX + 'handoff-return',
  returnAction: API_PREFIX + 'handoff-return-action',
  titleRefresh: API_PREFIX + 'handoff-title-refresh',
})
const TITLE_PATH = ROUTES.titleRefresh
const ACTION_HEADER = 'x-dsh-tab-workspace-action'
const MAX_BODY_BYTES = 8 * 1024
const MAX_RETURN_BODY_BYTES = 64 * 1024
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

function assertPluginRequest(req, expected) {
  if (req.headers[ACTION_HEADER] !== expected) throw new RequestError(403, 'plugin_header_required')
}

async function readJson(req, limit = MAX_BODY_BYTES) {
  const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
  if (essence !== 'application/json') throw new RequestError(415, 'json_required')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > limit) throw new RequestError(413, 'body_too_large')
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

function readString(body, key, max = 256) {
  const value = body[key]
  if (typeof value !== 'string' || value.length === 0 || value.length > max) throw new RequestError(400, key + '_required')
  return value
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

function titleOf(ctx, session) {
  try {
    const snapshot = ctx.sessionTitle?.get?.(session)
    if (snapshot && typeof snapshot.title === 'string' && snapshot.title.trim()) return snapshot.title.trim()
  } catch (error) {}
  return ''
}

/** Resolve a live Session, resuming its runtime without starting a model turn when needed. */
async function resolveSession(ctx, sessionId) {
  let session
  try { session = ctx.sessions.get(sessionId) } catch (error) { session = undefined }
  if (session !== undefined) return session
  const controller = ctx.sessionController
  if (!controller || typeof controller.resolveAgent !== 'function') throw new RequestError(404, 'session_not_found')
  let result
  try { result = await controller.resolveAgent(sessionId) }
  catch (error) { throw new RequestError(404, 'session_not_found') }
  if (result && result.agent && result.agent.session) return result.agent.session
  if (result && result.error) {
    if (result.error.code === 'session/not-found') throw new RequestError(404, 'session_not_found')
    throw new RequestError(409, 'session_unavailable')
  }
  throw new RequestError(404, 'session_not_found')
}

export function apply(ctx, options = {}) {
  const ledger = options.ledger || createHandoffLedger({
    ...(options.ledgerFile ? { filePath: options.ledgerFile } : {}),
    ...(typeof options.now === 'function' ? { now: options.now } : {}),
    ...(typeof options.newId === 'function' ? { newId: options.newId } : {}),
  })
  const readRepoFacts = typeof options.repoFacts === 'function' ? options.repoFacts : collectRepoFacts
  const now = typeof options.now === 'function' ? options.now : function () { return Date.now() }
  const returnLocks = new Map()

  function registerRoute(path, method, action, bodyLimit, run, label) {
    ctx.effect(function () {
      return ctx.webServer.register({
        kind: 'exact',
        path: path,
        auth: 'required',
        handler: async function (req, res, peer) {
          try {
            assertOwner(peer)
            assertPluginRequest(req, action)
            if (req.method !== method) {
              res.setHeader('allow', method)
              sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
              return
            }
            const body = method === 'GET' ? undefined : await readJson(req, bodyLimit)
            const result = await run(req, body)
            sendJson(res, 200, { ok: true, ...result })
          } catch (error) {
            if (error instanceof RequestError) { sendJson(res, error.status, { ok: false, code: error.code }); return }
            if (error instanceof LedgerError) { sendJson(res, error.status, { ok: false, code: error.code }); return }
            ctx.logger?.warn?.('[dsh-tab-workspace] ' + label + ' failed', error)
            sendJson(res, 502, { ok: false, code: 'request_failed' })
          }
        },
      })
    }, 'dsh-tab-workspace: ' + label)
  }

  async function deliverReturn(body) {
    const handoffId = readString(body, 'handoffId', 128)
    const draft = validateReturnDraft(body)
    if (!draft.ok) throw new RequestError(400, draft.code)
    const previous = returnLocks.get(handoffId) || Promise.resolve()
    let release
    const gate = new Promise(function (resolve) { release = resolve })
    const tail = previous.then(function () { return gate })
    returnLocks.set(handoffId, tail)
    await previous.catch(function () {})
    try {
      const handoff = ledger.getHandoff(handoffId)
      if (!handoff) throw new RequestError(404, 'handoff_not_found')
      const existing = ledger.findReturnByHandoff(handoffId)
      if (existing) return { return: existing, alreadyReturned: true, handoff: handoff }
      const fromSession = await resolveSession(ctx, handoff.targetSessionId)
      const toSession = await resolveSession(ctx, handoff.sourceSessionId)
      const fromTitle = titleOf(ctx, fromSession) || handoff.targetSessionId
      const toTitle = titleOf(ctx, toSession) || handoff.sourceSessionId
      let attachments = draft.value.attachments
      if (attachments.filesAndCommits && fromSession.header && typeof fromSession.header.cwd === 'string') {
        let repo
        try { repo = await readRepoFacts(fromSession.header.cwd) } catch (error) { repo = undefined }
        if (repo) attachments = normalizeReturnAttachments({ ...attachments, repo: repo })
      }
      const createdAt = now()
      const returnId = ledger.nextReturnId()
      const messageId = randomUUID()
      const source = buildReturnSource({
        returnId: returnId, handoffId: handoffId,
        fromSessionId: handoff.targetSessionId, fromTitle: fromTitle, toSessionId: handoff.sourceSessionId,
        summary: draft.value.summary, createdAt: createdAt, deliveredAt: createdAt, attachments: attachments,
      })
      const content = buildReturnContent({
        summary: draft.value.summary, fromTitle: fromTitle, fromSessionId: handoff.targetSessionId, attachments: attachments,
      })
      let event
      try {
        event = toSession.append('user/message', {
          id: messageId, role: 'user',
          content: [{ type: 'text', text: content }],
          source: source,
        }, { surfaceOp: 'append' })
      } catch (error) {
        ctx.logger?.warn?.('[dsh-tab-workspace] could not append handoff return', error)
        throw new RequestError(409, 'return_append_failed')
      }
      if (ctx.sessions && typeof ctx.sessions.flush === 'function') {
        try { await ctx.sessions.flush(toSession) } catch (error) { ctx.logger?.warn?.('[dsh-tab-workspace] handoff return flush failed', error) }
      }
      const delivered = ledger.deliverReturn({
        id: returnId, handoffId: handoffId, summary: draft.value.summary, attachments: attachments,
        createdAt: createdAt, deliveredAt: createdAt, messageId: messageId,
        seq: event && typeof event.seq === 'number' ? event.seq : null,
      })
      return { return: delivered.return, alreadyReturned: delivered.existing, handoff: ledger.getHandoff(handoffId) }
    } finally {
      release()
      if (returnLocks.get(handoffId) === tail) returnLocks.delete(handoffId)
    }
  }

  // Register the read/return helper routes first so the historical title route stays last.
  registerRoute(ROUTES.ledger, 'GET', 'read-handoff', MAX_BODY_BYTES, async function (req) {
    let url
    try { url = new URL(req.url || '/', 'http://localhost') } catch (error) { throw new RequestError(400, 'invalid_url') }
    const sessionId = url.searchParams.get('sessionId') || ''
    if (!sessionId || sessionId.length > 256) throw new RequestError(400, 'session_id_required')
    return ledger.forSession(sessionId)
  }, 'handoff ledger read')

  registerRoute(ROUTES.link, 'POST', 'record-handoff', MAX_BODY_BYTES, async function (req, body) {
    const sourceSessionId = readString(body, 'sourceSessionId', 256)
    const targetSessionId = readString(body, 'targetSessionId', 256)
    if (sourceSessionId === targetSessionId) throw new RequestError(400, 'same_session')
    if (body.mode !== 'latest' && body.mode !== 'full') throw new RequestError(400, 'invalid_mode')
    const result = ledger.recordHandoff({ sourceSessionId: sourceSessionId, targetSessionId: targetSessionId, mode: body.mode })
    return { handoff: result.handoff, created: result.created }
  }, 'handoff link record')

  registerRoute(ROUTES.handoffReturn, 'POST', 'deliver-return', MAX_RETURN_BODY_BYTES, async function (req, body) { return deliverReturn(body) }, 'handoff return delivery')

  registerRoute(ROUTES.returnAction, 'POST', 'return-action', MAX_BODY_BYTES, async function (req, body) {
    const returnId = readString(body, 'returnId', 128)
    if (body.action !== 'keep' && body.action !== 'continue') throw new RequestError(400, 'invalid_action')
    const record = ledger.setReturnStatus(returnId, body.action === 'keep' ? 'kept' : 'continued')
    return { return: record }
  }, 'handoff return action')

  registerRoute(TITLE_PATH, 'POST', 'refresh-title', MAX_BODY_BYTES, async function (req, body) {
    const sessionId = readSessionId(body)
    return refreshTitle(ctx, sessionId)
  }, 'handoff summary title refresh')
}
