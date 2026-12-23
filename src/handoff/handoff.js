/** Create a handoff session in the source workspace and deliver the handoff context. */

function failedResult(result, label) {
  const error = result && result.error
  const detail = error ? (error.code ? error.code + ': ' : '') + (error.message || 'unknown error') : 'unknown error'
  return new Error(label + ': ' + detail)
}

/**
 * Create the target session, apply the chosen model, send the handoff prompt,
 * and open the new page. Deliberately never calls `session.rename`: an explicit
 * rename pins a user-sourced title, while leaving the title unset lets DSH's
 * own title provider summarize the handoff context into the session title.
 */
export async function launchHandoff(ctx, sourceId, spec) {
  const source = ctx.sessions.list.getSnapshot().byId[sourceId]
  const preset = source && source.projectionValues ? source.projectionValues.agentPreset : undefined
  const createOptions = { workspaceId: spec.workspaceId }
  if (typeof preset === 'string' && preset !== '') createOptions.agentPreset = preset
  const newId = await ctx.sessions.create(createOptions)
  const reference = ctx.sessions.retain(newId, { source: 'controllerOperation', connection: true })
  try {
    const binding = await reference.ready
    const directory = ctx.modelDirectories.directoryFor(newId)
    await directory.load()
    const selected = await directory.select(spec.selection)
    if (!selected.ok) throw failedResult(selected, 'select model')
    const accepted = await binding.session.prompt([{ type: 'text', text: spec.prompt }], 'queue')
    if (!accepted.ok) throw failedResult(accepted, 'send handoff context')
    ctx.uiWorkspace.openSession(newId)
    return newId
  } finally {
    reference.release()
  }
}

const TITLE_REFRESH_PATH = 'api/dsh-tab-workspace/handoff-title-refresh'
const TITLE_REFRESH_HEADER = 'x-dsh-tab-workspace-action'

function pause(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms) })
}

/**
 * Ask the host companion to retry DSH's own context-summary title for a new
 * handoff session. The first automatic attempt can fail and leave the raw
 * fallback in place, so retry a few times; this runs in the background and
 * never blocks opening the new session. The host skips the refresh when a
 * provider title already exists or the user has renamed the session.
 * Returns the accepted title, or '' when no summary was obtained.
 */
export async function refreshSummaryTitle(sessionId, options = {}) {
  const attempts = Number.isInteger(options.attempts) && options.attempts > 0 ? options.attempts : 3
  const retryDelayMs = Number.isFinite(options.retryDelayMs) && options.retryDelayMs >= 0 ? options.retryDelayMs : 1200
  const request = options.request || fetch
  const wait = options.wait || pause
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await request(TITLE_REFRESH_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [TITLE_REFRESH_HEADER]: 'refresh-title' },
        body: JSON.stringify({ sessionId }),
      })
      if (response.ok) {
        const result = await response.json()
        if (result && result.ok === true && typeof result.title === 'string' && result.title.length > 0) return result.title
      } else if (response.status === 403 || response.status === 404 || response.status === 405) {
        // Not an owner, unknown session, or endpoint unavailable: retrying cannot help.
        return ''
      }
    } catch (error) {
      // Network hiccup while the host reloads: try again below.
    }
    if (attempt + 1 < attempts) await wait(retryDelayMs)
  }
  return ''
}
