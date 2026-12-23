import assert from 'node:assert/strict'
import test from 'node:test'
import {
  appendTerminalOutput, filterOverview, flattenOverviewItems, moveOverviewSelection, overviewTypeCounts,
  reconcileOverviewSelection, stripTerminalAnsi, terminalPreviewLines,
} from '../src/overview/logic.js'
import {
  attachmentDescriptions, buildContinuePrompt, buildReturnContent, buildReturnSource, draftReturnSummary,
  MAX_RETURN_SUMMARY, normalizeReturnAttachments, parseReturnSource, validateReturnDraft,
} from '../src/handoff/return-logic.js'
import { createHandoffReturnNodeDefinition, RETURN_NODE_KIND } from '../src/handoff/return-node.js'
import { parseGitStatus, parseRepoFacts } from '../handoff-repo.js'

const contexts = [
  {
    key: 'conversation:s1', kind: 'conversation', id: 's1', title: '交接评审：回传闭环', badge: '对话', active: true, lastSeen: 9,
    items: [
      { id: 'terminal:1', tabId: 'terminal:1', kind: 'terminal', typeLabel: '终端', label: 'pnpm test --watch', running: true, preview: { kind: 'terminal', lines: ['$ pnpm test --watch', '74 tests passed'] } },
      { id: 'browser:1', tabId: 'browser:1', kind: 'browser', typeLabel: '浏览器', label: 'Figma — 交接评审', running: false, preview: { kind: 'browser', url: 'https://figma.com' } },
    ],
  },
  {
    key: 'conversation:s2', kind: 'conversation', id: 's2', title: '整理代码并提交更新文档', badge: '对话', active: false, lastSeen: 7,
    items: [
      { id: 'terminal:2', tabId: 'terminal:2', kind: 'terminal', typeLabel: '终端', label: 'pnpm dev', running: false, preview: { kind: 'terminal', lines: [] } },
      { id: 'browser:2', tabId: 'browser:2', kind: 'browser', typeLabel: '浏览器', label: 'GitHub PR #24823', running: false, preview: { kind: 'browser' } },
    ],
  },
  {
    key: 'panel:github', kind: 'panel', id: 'github', title: 'GitHub', badge: 'GitHub', active: false, lastSeen: 5,
    items: [
      { id: 'terminal:3', tabId: 'terminal:3', kind: 'terminal', typeLabel: '终端', label: 'gh run watch', running: true, preview: { kind: 'terminal', lines: [] } },
      { id: 'panel:github', tabId: 'panel:github', kind: 'panel', typeLabel: '面板', label: 'GitHub', running: false, preview: { kind: 'panel' } },
    ],
  },
]

test('overview counts every tag type independent of search and filter', () => {
  assert.deepEqual(overviewTypeCounts(contexts), { all: 6, terminal: 3, browser: 2, panel: 1 })
  const filtered = filterOverview(contexts, { query: 'watch', filter: 'all' })
  assert.deepEqual(filtered.typeCounts, { all: 6, terminal: 3, browser: 2, panel: 1 })
  assert.equal(filtered.matchCount, 2)
  assert.equal(filtered.contextCount, 2)
  assert.deepEqual(Array.from(filtered.groups, g => g.title), ['交接评审：回传闭环', 'GitHub'])
  assert.deepEqual(Array.from(filtered.groups[0].items, i => i.label), ['pnpm test --watch'])
  assert.equal(filtered.groups[0].matched, true)
})

test('overview search covers tag labels, type synonyms and context names without mutating sources', () => {
  const before = JSON.stringify(contexts)
  assert.deepEqual(Array.from(filterOverview(contexts, { query: '浏览器' }).groups[0].items, i => i.kind), ['browser'])
  const byContext = filterOverview(contexts, { query: '整理代码' })
  assert.equal(byContext.groups.length, 1)
  assert.equal(byContext.groups[0].items.length, 2, 'a context-name hit keeps all of its typed tabs')
  assert.equal(byContext.matchCount, 2)
  assert.equal(filterOverview(contexts, { query: 'does-not-exist' }).groups.length, 0)
  assert.equal(JSON.stringify(contexts), before)
})

test('overview type filter keeps group order and counts filtered tags', () => {
  const result = filterOverview(contexts, { query: '', filter: 'terminal' })
  assert.deepEqual(Array.from(result.groups, g => g.count), [1, 1, 1])
  assert.equal(result.matchCount, 3)
  assert.equal(result.totalCount, 6)
})

test('overview selection uses context+tab identity so equal child ids never collide', () => {
  const cloned = { ...contexts[0], key: 'conversation:clone', title: '另一处', items: [{ id: 'terminal:1', kind: 'terminal', typeLabel: '终端', label: '另一个终端', running: false }] }
  const result = filterOverview([contexts[0], cloned], {})
  const flat = flattenOverviewItems(result.groups)
  assert.equal(flat.length, 3)
  assert.equal(new Set(flat.map(e => e.selectionKey)).size, 3)
  const second = flat[2].selectionKey
  assert.equal(reconcileOverviewSelection(flat, second), second)
  assert.equal(reconcileOverviewSelection(flat, 'missing'), flat[0].selectionKey)
  assert.equal(moveOverviewSelection(flat, flat[0].selectionKey, -1), flat[flat.length - 1].selectionKey)
  assert.equal(moveOverviewSelection(flat, flat[flat.length - 1].selectionKey, 1), flat[0].selectionKey)
  assert.equal(moveOverviewSelection([], 'x', 1), null)
})

test('terminal snapshot stripping removes escapes, folds carriage returns and bounds preview rows', () => {
  const raw = '\u001b[31m$ pnpm test\u001b[0m\r\n74 passed\r\n' + Array.from({ length: 8 }, (_, i) => 'line ' + i).join('\n') + '\n'
  assert.equal(stripTerminalAnsi('\u001b]0;title\u0007ok'), 'ok')
  const lines = terminalPreviewLines(raw, { maxLines: 4, maxCols: 20 })
  assert.deepEqual(lines, ['line 4', 'line 5', 'line 6', 'line 7'])
  assert.equal(terminalPreviewLines('\u001b[32m' + 'x'.repeat(40) + '\u001b[0m', { maxLines: 1, maxCols: 12 })[0], 'xxxxxxxxxxx…')
})

test('incremental terminal output accumulates with ANSI stripped and stays bounded', () => {
  let buffer = ''
  buffer = appendTerminalOutput(buffer, '\u001b[32m$ pnpm test\u001b[0m\r\n')
  buffer = appendTerminalOutput(buffer, '74 passed\n')
  buffer = appendTerminalOutput(buffer, '\u001b[2K\u001b[1Gprogress 100%\n')
  assert.match(buffer, /74 passed/); assert.match(buffer, /progress 100%/); assert.doesNotMatch(buffer, /\u001b/)
  assert.equal(appendTerminalOutput('abcdef', 'ghij', 5), 'fghij')
  assert.equal(appendTerminalOutput('ab', '\u0008d'), 'ad')
})

test('return draft validation normalizes attachments and bounds the editable summary', () => {
  const good = validateReturnDraft({ summary: '  完成，结果如下：  ', attachments: { keyResults: true, filesAndCommits: 1, fullRecord: true, extra: true } })
  assert.equal(good.ok, true)
  assert.equal(good.value.summary, '完成，结果如下：')
  assert.deepEqual(good.value.attachments, { keyResults: true, filesAndCommits: false, fullRecord: true })
  assert.equal(validateReturnDraft({ summary: '   ' }).code, 'summary_required')
  assert.equal(validateReturnDraft({ summary: 'x'.repeat(MAX_RETURN_SUMMARY + 1) }).code, 'summary_too_long')
  assert.equal(validateReturnDraft({ summary: 'ok', attachments: [] }).code, 'invalid_attachments')
  const withRepo = normalizeReturnAttachments({ filesAndCommits: true, repo: { cwd: '/work', head: 'abc1234', changes: [{ status: 'M', path: 'a.js' }, { path: '' }] } })
  assert.deepEqual(withRepo.repo, { cwd: '/work', head: 'abc1234', changes: [{ status: 'M', path: 'a.js' }] })
})

test('return draft prefill uses the latest assistant report and has a safe empty fallback', () => {
  const assistant = text => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  assert.equal(draftReturnSummary([assistant('older'), assistant('latest report')]), 'latest report')
  assert.match(draftReturnSummary([]), /已完成交接续做/)
  assert.equal(draftReturnSummary([assistant('x'.repeat(20))], 10).length, 10)
})

test('return content names its source, keeps the summary and lists only selected attachments', () => {
  const content = buildReturnContent({
    summary: '完成 ' + '\u2713', fromTitle: '回传摘要与 PR 验证', fromSessionId: 's-new',
    attachments: { keyResults: true, filesAndCommits: true, fullRecord: false, repo: { cwd: '/work/repo', head: 'ca3afb4', changes: [{ status: 'M', path: 'src/a.js' }] } },
  })
  assert.match(content, /来自「回传摘要与 PR 验证」的摘要/)
  assert.match(content, /完成 ✓/)
  assert.match(content, /关键结果/)
  assert.match(content, /文件与提交：工作区 \/work\/repo · HEAD ca3afb4 · 1 个变更/)
  assert.doesNotMatch(content, /完整对话记录/)
  const without = buildReturnContent({ summary: '完成', fromTitle: '接手', fromSessionId: 's-new', attachments: {} })
  assert.doesNotMatch(without, /附带引用/)
  assert.match(without, /既有历史保持不变/)
})

test('return source round-trips and rejects ordinary user or malformed records', () => {
  const input = {
    returnId: 'r1', handoffId: 'h1', fromSessionId: 's2', fromTitle: '接手会话', toSessionId: 's1',
    summary: '结果摘要', createdAt: 100, deliveredAt: 100, attachments: { keyResults: true, filesAndCommits: false, fullRecord: false },
  }
  const source = buildReturnSource(input)
  assert.equal(source.kind, 'tab-workspace/handoff-return')
  assert.equal(source.form, 'relay')
  const parsed = parseReturnSource(source)
  assert.equal(parsed.returnId, 'r1'); assert.equal(parsed.summary, '结果摘要'); assert.equal(parsed.fromTitle, '接手会话')
  assert.equal(parseReturnSource({ kind: 'user' }), null)
  assert.equal(parseReturnSource({ kind: 'tab-workspace/handoff-return' }), null)
  assert.equal(parseReturnSource({ ...source, handoffReturn: { ...source.handoffReturn, summary: '  ' } }), null)
})

test('continue prompt is explicit and attachment descriptions stay bounded/localized', () => {
  assert.match(buildContinuePrompt('接手会话'), /接手会话「接手会话」/)
  assert.match(buildContinuePrompt('接手会话'), /继续推进原任务/)
  const dictionary = { returnAttKeyResultsCard: '关键验证结果', returnAttFilesCommits: '文件与提交', returnAttFullRecord: '完整对话记录' }
  const labels = attachmentDescriptions({ keyResults: true, filesAndCommits: true, repo: { head: 'ca3afb4' }, fullRecord: true }, k => dictionary[k])
  assert.deepEqual(labels, ['关键验证结果', '文件与提交 ca3afb4', '完整对话记录'])
})

test('return node definition claims only its own appended user message and yields a chat card node', () => {
  const def = createHandoffReturnNodeDefinition()
  const source = buildReturnSource({
    returnId: 'r1', handoffId: 'h1', fromSessionId: 's2', fromTitle: '接手会话', toSessionId: 's1',
    summary: '摘要', createdAt: 1, deliveredAt: 1, attachments: {},
  })
  const event = { type: 'user/message', seq: 42, time: 1000, surfaceOp: 'append', data: { id: 'm1', role: 'user', content: [{ type: 'text', text: 'x' }], source } }
  const matched = def.match(event)
  assert.deepEqual(matched, { id: 'r1', role: 'start', exclusive: true })
  assert.equal(def.match({ ...event, data: { ...event.data, source: { kind: 'user' } } }), null)
  assert.equal(def.match({ ...event, surfaceOp: 'replace' }), null)
  const state = def.start({ key: 'return:r1', id: 'r1' }, { event, role: 'start' })
  assert.equal(state.returnId, 'r1'); assert.equal(state.seq, 42)
  const context = { key: 'return:r1', id: 'r1', state, start: { location: { kind: 'unresolved' }, event, role: 'start' } }
  const node = def.buildViewNode(context)
  assert.equal(node.kind, RETURN_NODE_KIND); assert.equal(node.target, 'chat'); assert.equal(node.data.returnId, 'r1'); assert.equal(node.anchorSeq, 41.9)
})

test('git facts parser keeps bounded status and HEAD without running a command', () => {
  const changes = parseGitStatus(' M src/a.js\nR  old.js -> new.js\n?? "a b.txt"\n')
  assert.deepEqual(changes, [{ status: 'M', path: 'src/a.js' }, { status: 'R', path: 'new.js' }, { status: '??', path: 'a b.txt' }])
  const facts = parseRepoFacts('/work', 'ca3afb4\n', ' M src/a.js\n')
  assert.deepEqual(facts, { cwd: '/work', head: 'ca3afb4', changes: [{ status: 'M', path: 'src/a.js' }] })
})
