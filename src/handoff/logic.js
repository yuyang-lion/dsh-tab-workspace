/** Pure handoff helpers shared by the client plugin and its Node tests. */

/** Join only human-visible text blocks (reasoning and tool calls are not messages). */
export function contentText(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) parts.push(block.text)
  }
  return parts.join('\n\n')
}

/**
 * Read the newest real user instruction and the newest assistant text from a
 * Session event window. Runtime-context user events are deliberately ignored.
 */
export function extractLatestFromEntries(entries) {
  let latestInstruction = ''
  let latestReport = ''
  const list = Array.isArray(entries) ? entries : []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const entry = list[i]
    const event = entry && entry.type === 'event' && entry.event ? entry.event : entry
    if (!event || typeof event !== 'object') continue
    if (!latestInstruction && event.type === 'user/message' && event.data && event.data.source && event.data.source.kind === 'user') {
      const text = contentText(event.data.content).trim()
      if (text) latestInstruction = text
    }
    if (!latestReport && event.type === 'assistant/message') {
      const text = contentText(event.data && event.data.message && event.data.message.content).trim()
      if (text) latestReport = text
    }
    if (latestInstruction && latestReport) break
  }
  return { latestInstruction, latestReport }
}

/** Extract the exact original session-record path from DSH's Markdown export. */
export function extractSourcePath(markdown) {
  const lines = String(markdown || '').split(/\r?\n/)
  const start = lines.findIndex(line => line.trim() === 'Session file:')
  if (start < 0) return ''
  let i = start + 1
  while (i < lines.length && lines[i].trim() === '') i += 1
  if (i >= lines.length) return ''
  const opener = /^(```+)/.exec(lines[i])
  if (!opener) return ''
  const fence = opener[1]
  const body = []
  i += 1
  while (i < lines.length && !lines[i].startsWith(fence)) { body.push(lines[i]); i += 1 }
  return body.join('\n').trim()
}

/** Parse the H1 title from DSH's Markdown export (used only as a fallback). */
export function extractMarkdownTitle(markdown) {
  const match = /^# (.*)$/m.exec(String(markdown || ''))
  return match ? match[1].trim() : ''
}

/** Flatten the live model catalog into the choices shown by the picker. */
export function flattenModels(groups) {
  const choices = []
  for (const group of groups || []) {
    if (!group || !Array.isArray(group.models)) continue
    for (const model of group.models) {
      choices.push({ group, model, provider: group.id, modelId: model.id })
    }
  }
  return choices
}

/** Find the group/model pair for a pending selection; returns null when unavailable. */
export function findModelSelection(groups, selection) {
  if (!selection) return null
  for (const choice of flattenModels(groups)) {
    if (choice.provider === selection.provider && choice.modelId === selection.model) return choice
  }
  return null
}

/** The effort metadata for a model, or undefined when it has no reasoning options. */
export function effortsOf(model) {
  return model && model.reasoning && Array.isArray(model.reasoning.efforts) ? model.reasoning.efforts : []
}

/** The default effort of a model (undefined when the provider owns the default). */
export function defaultEffortOf(model) {
  return model && model.reasoning ? model.reasoning.defaultEffort : undefined
}

/** Human label for an effort id, falling back to the id itself. */
export function effortNameOf(model, effort) {
  if (effort === undefined || effort === null) return ''
  const found = effortsOf(model).find(level => level.id === effort)
  return found && found.name ? found.name : String(effort)
}

/** Describe the workspace factually; the receiving agent is told to trust files over stale prose. */
export function workspaceStateText(input) {
  const lines = []
  lines.push('- 工作区：' + (input.workspaceTitle || '未命名工作区'))
  lines.push('- 路径：' + (input.workspacePath || '（未知）'))
  lines.push('- 请直接检查该工作区的实际文件、目录与最新命令结果，不要根据旧对话猜测现状。')
  return lines.join('\n')
}

/** Build the first prompt sent to the new agent for the selected context mode. */
export function buildHandoffPrompt(input) {
  const title = input.sessionTitle || '未命名会话'
  const path = input.sourcePath || ''
  const recordLine = path
    ? '原会话记录存放路径：' + path
    : '原会话记录：未能取得存放路径（会话 ID：' + input.sessionId + '）'
  const workspace = workspaceStateText(input)
  if (input.mode === 'full') {
    return [
      '你正在接手另一个智能体尚未完成的工作。',
      '请先从头到尾阅读下面的原会话完整记录，再开始工作。原会话保持不变。',
      '',
      recordLine,
      '原会话：' + title + '（会话 ID：' + input.sessionId + '）',
      '当前工作区：' + (input.workspaceTitle || '未命名工作区') + '（' + (input.workspacePath || '未知路径') + '）',
      '',
      '<原会话完整记录>',
      String(input.transcript || '').trim(),
      '</原会话完整记录>',
      '',
      '以上是原会话的全部记录。请基于它继续上面的用户指令。'
    ].join('\n')
  }
  return [
    '你正在接手另一个智能体尚未完成的工作。以下是你目前能拿到的「最新状态」。',
    '',
    recordLine,
    '原会话：' + title + '（会话 ID：' + input.sessionId + '）',
    '当前工作区：' + (input.workspaceTitle || '未命名工作区') + '（' + (input.workspacePath || '未知路径') + '）',
    '',
    '## 你最近一条指令（来自原会话用户）',
    String(input.latestInstruction || '').trim() || '（原会话没有可提取的用户指令。）',
    '',
    '## 上一个智能体的最新进展汇报',
    String(input.latestReport || '').trim() || '（原会话没有可提取的助手进展汇报，请先检查工作区。）',
    '',
    '## 当前工作区状态',
    workspace,
    '',
    '请以工作区里的实际文件与最新结果为准，从中断点继续完成上面的用户指令。需要查旧细节时，请自行读取上面的原会话记录路径；不要假设自己已经看过未提供的历史。原会话保持不变。'
  ].join('\n')
}
