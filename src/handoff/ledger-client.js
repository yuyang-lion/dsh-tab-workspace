/**
 * Client-side store for host handoff ledger reads and mutations.
 * UI surfaces subscribe to one immutable snapshot; failed refreshes keep the
 * previously known links so a transient network error never hides the bar.
 */

export const LEDGER_READ_PATH = 'api/dsh-tab-workspace/handoff-ledger'
export const LEDGER_LINK_PATH = 'api/dsh-tab-workspace/handoff-link'
export const LEDGER_RETURN_PATH = 'api/dsh-tab-workspace/handoff-return'
export const LEDGER_ACTION_PATH = 'api/dsh-tab-workspace/handoff-return-action'
const ACTION_HEADER = 'x-dsh-tab-workspace-action'

function emptyState() { return { handoffs: {}, returns: {}, loadedSessions: {} } }

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) }

function withHandoff(state, handoff) {
  if (!isObject(handoff) || typeof handoff.id !== 'string' || !handoff.id) return state
  return { ...state, handoffs: { ...state.handoffs, [handoff.id]: { ...handoff } } }
}

function withReturn(state, record) {
  if (!isObject(record) || typeof record.id !== 'string' || !record.id) return state
  const returns = { ...state.returns, [record.id]: { ...record } }
  let handoffs = state.handoffs
  if (typeof record.handoffId === 'string' && handoffs[record.handoffId]) {
    handoffs = { ...handoffs, [record.handoffId]: { ...handoffs[record.handoffId], returnId: record.id } }
  }
  return { ...state, handoffs: handoffs, returns: returns }
}

export function handoffForTarget(state, sessionId) {
  if (!state || !state.handoffs || typeof sessionId !== 'string') return undefined
  return Object.values(state.handoffs)
    .filter(function (handoff) { return handoff && handoff.targetSessionId === sessionId })
    .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0) })[0]
}

export function handoffById(state, handoffId) {
  return state && state.handoffs ? state.handoffs[handoffId] : undefined
}

export function returnById(state, returnId) {
  return state && state.returns ? state.returns[returnId] : undefined
}

export function returnForHandoff(state, handoffId) {
  if (!state || !state.returns) return undefined
  const handoff = handoffById(state, handoffId)
  if (handoff && handoff.returnId && state.returns[handoff.returnId]) return state.returns[handoff.returnId]
  return Object.values(state.returns).find(function (record) { return record && record.handoffId === handoffId })
}

export function returnsForSession(state, sessionId, direction) {
  if (!state || !state.returns) return []
  return Object.values(state.returns).filter(function (record) {
    if (!record) return false
    if (direction === 'from') return record.fromSessionId === sessionId
    if (direction === 'to') return record.toSessionId === sessionId
    return record.fromSessionId === sessionId || record.toSessionId === sessionId
  }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0) })
}

async function readBody(response) {
  let payload
  try { payload = await response.json() } catch (error) { payload = undefined }
  if (!response.ok || !payload || payload.ok !== true) {
    const code = payload && typeof payload.code === 'string' ? payload.code : 'request_failed'
    const error = new Error(code)
    error.code = code
    error.status = response.status
    throw error
  }
  return payload
}

export function createHandoffLedgerClient(options = {}) {
  const request = typeof options.request === 'function' ? options.request : function (url, init) { return fetch(url, init) }
  let state = emptyState()
  const listeners = new Set()

  function notify() {
    const current = Array.from(listeners)
    for (let i = 0; i < current.length; i += 1) { try { current[i]() } catch (error) {} }
  }
  function commit(next) { state = next; notify() }

  return {
    getSnapshot() { return state },
    subscribe(listener) {
      if (typeof listener !== 'function') return function () {}
      listeners.add(listener)
      return function () { listeners.delete(listener) }
    },

    async refreshSession(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return state
      const response = await request(LEDGER_READ_PATH + '?sessionId=' + encodeURIComponent(sessionId), {
        method: 'GET', headers: { [ACTION_HEADER]: 'read-handoff' },
      })
      const payload = await readBody(response)
      let next = state
      for (const handoff of Array.isArray(payload.handoffs) ? payload.handoffs : []) next = withHandoff(next, handoff)
      for (const record of Array.isArray(payload.returns) ? payload.returns : []) next = withReturn(next, record)
      next = { ...next, loadedSessions: { ...next.loadedSessions, [sessionId]: true } }
      commit(next)
      return state
    },

    async recordLink(input) {
      const response = await request(LEDGER_LINK_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [ACTION_HEADER]: 'record-handoff' },
        body: JSON.stringify({ sourceSessionId: input.sourceSessionId, targetSessionId: input.targetSessionId, mode: input.mode }),
      })
      const payload = await readBody(response)
      if (payload.handoff) commit(withHandoff(state, payload.handoff))
      return payload.handoff
    },

    async deliverReturn(input) {
      const response = await request(LEDGER_RETURN_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [ACTION_HEADER]: 'deliver-return' },
        body: JSON.stringify({ handoffId: input.handoffId, summary: input.summary, attachments: input.attachments }),
      })
      const payload = await readBody(response)
      let next = state
      if (payload.handoff) next = withHandoff(next, payload.handoff)
      if (payload.return) next = withReturn(next, payload.return)
      commit(next)
      return payload
    },

    async setReturnAction(returnId, action) {
      const response = await request(LEDGER_ACTION_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [ACTION_HEADER]: 'return-action' },
        body: JSON.stringify({ returnId: returnId, action: action }),
      })
      const payload = await readBody(response)
      if (payload.return) commit(withReturn(state, payload.return))
      return payload.return
    },

    /** Local optimistic status for the keep action; the host still owns durability. */
    acceptReturnRecord(record) { commit(withReturn(state, record)) },
  }
}
