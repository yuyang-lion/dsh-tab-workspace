/**
 * Host-owned ledger for handoff links and their one-time return summaries.
 *
 * DSH session logs stay authoritative for conversation history. This small
 * JSON ledger only remembers which source/target pair was created by a handoff
 * and the delivery/action state of its return card. It has no third-party
 * dependencies and writes atomically with owner-only permissions.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const HANDOFF_LEDGER_VERSION = 1
export const MAX_LEDGER_HANDOFFS = 500
export const MAX_LEDGER_RETURNS = 500
export const HANDOFF_MODES = ['latest', 'full']

export class LedgerError extends Error {
  constructor(code, status = 400) {
    super(code)
    this.name = 'LedgerError'
    this.code = code
    this.status = status
  }
}

export function defaultHandoffLedgerPath(env = process.env, home = os.homedir()) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  const root = configured || path.join(home, '.dsh')
  return path.join(root, 'state', 'dsh-tab-workspace', 'handoffs.json')
}

function isSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validHandoff(value) {
  return isPlainObject(value)
    && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128
    && isSessionId(value.sourceSessionId) && isSessionId(value.targetSessionId)
    && value.sourceSessionId !== value.targetSessionId
    && HANDOFF_MODES.includes(value.mode)
    && Number.isFinite(value.createdAt)
    && (value.returnId === null || value.returnId === undefined || typeof value.returnId === 'string')
}

function validReturn(value) {
  return isPlainObject(value)
    && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128
    && typeof value.handoffId === 'string' && value.handoffId.length > 0
    && isSessionId(value.fromSessionId) && isSessionId(value.toSessionId)
    && typeof value.summary === 'string' && value.summary.trim().length > 0
    && Number.isFinite(value.createdAt)
    && ['delivered', 'kept', 'continued'].includes(value.status)
}

function normalizeLedger(raw) {
  const clean = { version: HANDOFF_LEDGER_VERSION, handoffs: {}, returns: {} }
  if (!isPlainObject(raw) || raw.version !== HANDOFF_LEDGER_VERSION) return clean
  if (isPlainObject(raw.handoffs)) {
    for (const entry of Object.values(raw.handoffs).slice(0, MAX_LEDGER_HANDOFFS)) {
      if (!validHandoff(entry)) continue
      clean.handoffs[entry.id] = { ...entry, returnId: entry.returnId ?? null }
    }
  }
  if (isPlainObject(raw.returns)) {
    for (const entry of Object.values(raw.returns).slice(0, MAX_LEDGER_RETURNS)) {
      if (!validReturn(entry)) continue
      clean.returns[entry.id] = { ...entry }
    }
  }
  // A ledger written by an interrupted version must not advertise a return that has no record.
  for (const handoff of Object.values(clean.handoffs)) {
    if (handoff.returnId && !clean.returns[handoff.returnId]) handoff.returnId = null
  }
  return clean
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

export function createHandoffLedger(options = {}) {
  const filePath = options.filePath || defaultHandoffLedgerPath()
  const now = typeof options.now === 'function' ? options.now : function () { return Date.now() }
  const createId = typeof options.newId === 'function' ? options.newId : function () { return randomUUID() }
  const log = typeof options.log === 'function' ? options.log : function () {}
  let state = load()

  function load() {
    try {
      const text = fs.readFileSync(filePath, 'utf8')
      return normalizeLedger(JSON.parse(text))
    } catch (error) {
      if (error && error.code !== 'ENOENT') log('could not read handoff ledger', error)
      return normalizeLedger(null)
    }
  }

  function persist(next) {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 })
      const temporary = filePath + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 8)
      fs.writeFileSync(temporary, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(temporary, filePath)
      state = next
    } catch (error) {
      throw new LedgerError('ledger_write_failed', 503)
    }
  }

  function lookupHandoff(handoffId) {
    if (typeof handoffId !== 'string' || !handoffId) throw new LedgerError('handoff_id_required', 400)
    const handoff = state.handoffs[handoffId]
    if (!handoff) throw new LedgerError('handoff_not_found', 404)
    return handoff
  }

  return {
    getFilePath() { return filePath },

    /** Return a detached copy of the whole ledger (for diagnostics and tests). */
    getState() { return clone(state) },

    /** Record a handoff link. Repeating the same pair is idempotent. */
    recordHandoff(input) {
      const sourceSessionId = input && input.sourceSessionId
      const targetSessionId = input && input.targetSessionId
      const mode = input && input.mode
      if (!isSessionId(sourceSessionId) || !isSessionId(targetSessionId)) throw new LedgerError('session_id_required', 400)
      if (sourceSessionId === targetSessionId) throw new LedgerError('same_session', 400)
      if (!HANDOFF_MODES.includes(mode)) throw new LedgerError('invalid_mode', 400)
      const existing = Object.values(state.handoffs).find(function (handoff) { return handoff.targetSessionId === targetSessionId })
      if (existing) {
        if (existing.sourceSessionId !== sourceSessionId) throw new LedgerError('target_already_linked', 409)
        if (existing.mode === mode) return { handoff: clone(existing), created: false }
        return { handoff: clone(existing), created: false }
      }
      const id = createId()
      const handoff = { id: id, sourceSessionId: sourceSessionId, targetSessionId: targetSessionId, mode: mode, createdAt: now(), returnId: null }
      const next = clone(state)
      next.handoffs[id] = handoff
      const ordered = Object.values(next.handoffs).sort(function (a, b) { return b.createdAt - a.createdAt })
      for (const old of ordered.slice(MAX_LEDGER_HANDOFFS)) delete next.handoffs[old.id]
      persist(next)
      return { handoff: clone(handoff), created: true }
    },

    getHandoff(handoffId) {
      const found = state.handoffs[handoffId]
      return found ? clone(found) : undefined
    },

    findHandoffForTarget(targetSessionId) {
      const found = Object.values(state.handoffs).find(function (handoff) { return handoff.targetSessionId === targetSessionId })
      return found ? clone(found) : undefined
    },

    findReturnByHandoff(handoffId) {
      const handoff = state.handoffs[handoffId]
      if (!handoff || !handoff.returnId) return undefined
      const found = state.returns[handoff.returnId]
      return found ? clone(found) : undefined
    },

    getReturn(returnId) {
      const found = state.returns[returnId]
      return found ? clone(found) : undefined
    },

    /** Ledger view for one session, used by the source bar and return card. */
    forSession(sessionId) {
      if (!isSessionId(sessionId)) return { handoffs: [], returns: [] }
      const handoffs = Object.values(state.handoffs)
        .filter(function (handoff) { return handoff.sourceSessionId === sessionId || handoff.targetSessionId === sessionId })
        .sort(function (a, b) { return b.createdAt - a.createdAt }).slice(0, 50)
      const returns = Object.values(state.returns)
        .filter(function (entry) { return entry.fromSessionId === sessionId || entry.toSessionId === sessionId })
        .sort(function (a, b) { return b.createdAt - a.createdAt }).slice(0, 50)
      return { handoffs: clone(handoffs), returns: clone(returns) }
    },

    nextReturnId() { return createId() },

    /**
     * Persist one delivered return after the caller appended the durable message.
     * A second delivery for the same handoff returns the original record instead
     * of creating another one (one return per handoff link in this version).
     */
    deliverReturn(input) {
      const handoff = lookupHandoff(input && input.handoffId)
      if (handoff.returnId) {
        const existing = state.returns[handoff.returnId]
        if (existing) return { return: clone(existing), existing: true }
      }
      const record = {
        id: input.id,
        handoffId: handoff.id,
        fromSessionId: handoff.targetSessionId,
        toSessionId: handoff.sourceSessionId,
        summary: input.summary,
        attachments: input.attachments || {},
        createdAt: Number.isFinite(input.createdAt) ? input.createdAt : now(),
        status: 'delivered',
        messageId: input.messageId,
        seq: input.seq,
        deliveredAt: Number.isFinite(input.deliveredAt) ? input.deliveredAt : now(),
      }
      if (!validReturn(record)) throw new LedgerError('invalid_return', 400)
      const next = clone(state)
      next.returns[record.id] = record
      next.handoffs[handoff.id].returnId = record.id
      const ordered = Object.values(next.returns).sort(function (a, b) { return b.createdAt - a.createdAt })
      for (const old of ordered.slice(MAX_LEDGER_RETURNS)) delete next.returns[old.id]
      persist(next)
      return { return: clone(record), existing: false }
    },

    /** Record the person's follow-up choice on a delivered return. */
    setReturnStatus(returnId, status) {
      if (status !== 'kept' && status !== 'continued') throw new LedgerError('invalid_action', 400)
      const current = state.returns[returnId]
      if (!current) throw new LedgerError('return_not_found', 404)
      if (current.status === status) return clone(current)
      const next = clone(state)
      const record = { ...next.returns[returnId], status: status }
      const stamp = now()
      if (status === 'continued') record.continuedAt = stamp
      if (status === 'kept') record.keptAt = stamp
      next.returns[returnId] = record
      persist(next)
      return clone(record)
    },
  }
}
