/** Read-only git facts for the optional "files & commits" return attachment. */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const runGit = promisify(execFile)

/** Parse porcelain status lines into bounded { status, path } records. */
export function parseGitStatus(text) {
  const changes = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    if (!raw.trim()) continue
    const code = raw.slice(0, 2).trim() || '?'
    let file = raw.slice(3).trim()
    if (file.includes(' -> ')) file = file.split(' -> ').pop().trim()
    if (file.startsWith('"') && file.endsWith('"')) file = file.slice(1, -1)
    if (!file) continue
    changes.push({ status: code.slice(0, 4), path: file.slice(0, 512) })
    if (changes.length >= 24) break
  }
  return changes
}

/** Build the attachment facts from already-collected command output. */
export function parseRepoFacts(cwd, headOutput, statusOutput) {
  const head = String(headOutput || '').trim().split(/\r?\n/)[0].slice(0, 64)
  const changes = parseGitStatus(statusOutput)
  const facts = { cwd: String(cwd) }
  if (head) facts.head = head
  if (changes.length > 0) facts.changes = changes
  return facts
}

/**
 * Collect HEAD and changed paths from the recipient Session's working
 * directory. This is a read-only, user-triggered lookup; failures simply mean
 * the attachment falls back to the workspace path.
 */
export async function collectRepoFacts(cwd, options = {}) {
  if (typeof cwd !== 'string' || !cwd) return undefined
  const run = options.run || runGit
  const execOptions = { cwd, timeout: 2500, maxBuffer: 64 * 1024, windowsHide: true }
  let head = ''
  let status = ''
  try {
    const result = await run('git', ['-C', cwd, 'rev-parse', '--short', 'HEAD'], execOptions)
    head = typeof result === 'string' ? result : (result && result.stdout) || ''
  } catch (error) { head = '' }
  try {
    const result = await run('git', ['-C', cwd, 'status', '--porcelain'], execOptions)
    status = typeof result === 'string' ? result : (result && result.stdout) || ''
  } catch (error) { status = '' }
  return parseRepoFacts(cwd, head, status)
}
