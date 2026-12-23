/** Pure rules for a handoff return summary, its durable source, and its UI state. */
import { extractLatestFromEntries } from './logic.js'

export const RETURN_SOURCE_KIND = 'tab-workspace/handoff-return'
export const MAX_RETURN_SUMMARY = 12000
export const RETURN_ATTACHMENT_KEYS = ['keyResults', 'filesAndCommits', 'fullRecord']

export function normalizeReturnAttachments(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const result = {}
  for (const key of RETURN_ATTACHMENT_KEYS) result[key] = source[key] === true
  if (source.repo && typeof source.repo === 'object' && !Array.isArray(source.repo)) {
    const repo = source.repo
    const normalized = {}
    if (typeof repo.cwd === 'string' && repo.cwd) normalized.cwd = repo.cwd.slice(0, 2048)
    if (typeof repo.head === 'string' && repo.head) normalized.head = repo.head.slice(0, 64)
    if (Array.isArray(repo.changes)) {
      normalized.changes = repo.changes.slice(0, 24).map(function (change) {
        if (!change || typeof change !== 'object') return null
        const path = typeof change.path === 'string' ? change.path.slice(0, 512) : ''
        const status = typeof change.status === 'string' ? change.status.slice(0, 8) : ''
        return path ? { status: status, path: path } : null
      }).filter(Boolean)
    }
    result.repo = normalized
  }
  return result
}

/** Validate an untrusted draft before the host creates a return record. */
export function validateReturnDraft(input) {
  const summary = input && typeof input.summary === 'string' ? input.summary.trim() : ''
  if (!summary) return { ok: false, code: 'summary_required' }
  if (summary.length > MAX_RETURN_SUMMARY) return { ok: false, code: 'summary_too_long' }
  if (input && input.attachments !== undefined && (input.attachments === null || typeof input.attachments !== 'object' || Array.isArray(input.attachments))) {
    return { ok: false, code: 'invalid_attachments' }
  }
  return { ok: true, value: { summary: summary, attachments: normalizeReturnAttachments(input && input.attachments) } }
}

/** Editable first draft for the return dialog: the recipient's latest assistant report. */
export function draftReturnSummary(entries, maxLength) {
  const limit = Number.isInteger(maxLength) && maxLength > 0 ? maxLength : 6000
  let report = ''
  try { report = extractLatestFromEntries(Array.isArray(entries) ? entries : []).latestReport.trim() } catch (error) { report = '' }
  if (!report) return '已完成交接续做，结果如下：\n\n- '
  return report.length > limit ? report.slice(0, limit - 1).trimEnd() + '…' : report
}

export function activeReturnAttachments(attachments) {
  return RETURN_ATTACHMENT_KEYS.filter(function (key) { return !!(attachments && attachments[key] === true) })
}

/** Human-and-model readable files/commit reference from host-collected facts. */
export function describeRepoFacts(repo) {
  if (!repo || typeof repo !== 'object') return ''
  const parts = []
  if (typeof repo.cwd === 'string' && repo.cwd) parts.push('工作区 ' + repo.cwd)
  if (typeof repo.head === 'string' && repo.head) parts.push('HEAD ' + repo.head)
  if (Array.isArray(repo.changes) && repo.changes.length > 0) {
    const paths = repo.changes.slice(0, 3).map(function (change) { return change && change.path ? change.path : '' }).filter(Boolean)
    parts.push(repo.changes.length + ' 个变更' + (paths.length > 0 ? '（' + paths.join('、') + (repo.changes.length > paths.length ? ' 等' : '') + '）' : ''))
  }
  return parts.join(' · ')
}

/** The durable, model-visible content appended to the original Session. */
export function buildReturnContent(input) {
  const summary = String(input && input.summary || '').trim()
  const fromTitle = input && input.fromTitle ? String(input.fromTitle) : '接手会话'
  const fromSessionId = input && input.fromSessionId ? String(input.fromSessionId) : '未知会话'
  const attachments = input && input.attachments ? input.attachments : {}
  const out = ['【接手会话回传】来自「' + fromTitle + '」的摘要', '', summary]
  const keys = activeReturnAttachments(attachments)
  if (keys.length > 0) {
    out.push('', '—— 附带引用 ——')
    if (attachments.keyResults) out.push('• 关键结果：见上方摘要中的要点')
    if (attachments.filesAndCommits) {
      const repoText = describeRepoFacts(attachments.repo)
      out.push('• 文件与提交：' + (repoText || '接手会话所在工作区（交接时可复验）'))
    }
    if (attachments.fullRecord) out.push('• 完整对话记录：接手会话「' + fromTitle + '」（会话 ID：' + fromSessionId + '）')
  }
  out.push('', '（这是接手会话回传的摘要，不是原会话的续写。原会话的既有历史保持不变。）')
  return out.join('\n')
}

/** The explicit follow-up prompt a person triggers when choosing to continue the original agent. */
export function buildContinuePrompt(fromTitle) {
  const title = fromTitle ? String(fromTitle) : '接手会话'
  return '我已查看接手会话「' + title + '」的回传摘要。请基于刚收到的回传摘要继续推进原任务；如果需要我确认，请直接说明。'
}

function cleanString(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * Validate the durable `user/message` source written by the return bridge.
 * Returns null for every other message source (ordinary user input, runtime
 * context, our own malformed records), so the definition never claims them.
 */
export function parseReturnSource(source) {
  if (!source || typeof source !== 'object' || source.kind !== RETURN_SOURCE_KIND) return null
  const data = source.handoffReturn
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const returnId = cleanString(data.returnId, 128)
  const handoffId = cleanString(data.handoffId, 128)
  const fromSessionId = cleanString(data.fromSessionId, 256)
  const toSessionId = cleanString(data.toSessionId, 256)
  const fromTitle = cleanString(data.fromTitle, 512)
  const summary = typeof data.summary === 'string' ? data.summary.trim() : ''
  if (!returnId || !handoffId || !fromSessionId || !fromTitle || !summary) return null
  const createdAt = Number.isFinite(data.createdAt) ? data.createdAt : 0
  const deliveredAt = Number.isFinite(data.deliveredAt) ? data.deliveredAt : createdAt
  return {
    returnId: returnId, handoffId: handoffId, fromSessionId: fromSessionId, toSessionId: toSessionId,
    fromTitle: fromTitle, summary: summary.slice(0, MAX_RETURN_SUMMARY),
    createdAt: createdAt, deliveredAt: deliveredAt,
    attachments: normalizeReturnAttachments(data.attachments),
  }
}

/** Build the `source` object stored on the appended `user/message` event. */
export function buildReturnSource(input) {
  return {
    kind: RETURN_SOURCE_KIND,
    form: 'relay',
    handoffReturn: {
      returnId: input.returnId,
      handoffId: input.handoffId,
      fromSessionId: input.fromSessionId,
      fromTitle: input.fromTitle,
      toSessionId: input.toSessionId,
      summary: input.summary,
      createdAt: input.createdAt,
      deliveredAt: input.deliveredAt,
      attachments: normalizeReturnAttachments(input.attachments),
    },
  }
}

/** One-line attachment labels for the delivered card, given a translator. */
export function attachmentDescriptions(attachments, t) {
  const list = []
  if (attachments && attachments.keyResults) list.push(t('returnAttKeyResultsCard'))
  if (attachments && attachments.filesAndCommits) {
    const head = attachments.repo && attachments.repo.head ? ' ' + attachments.repo.head : ''
    list.push(t('returnAttFilesCommits') + head)
  }
  if (attachments && attachments.fullRecord) list.push(t('returnAttFullRecord'))
  return list
}
