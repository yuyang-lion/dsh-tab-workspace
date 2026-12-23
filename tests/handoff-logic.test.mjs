import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildHandoffPrompt, contentText, defaultEffortOf, effortNameOf, extractLatestFromEntries,
  extractMarkdownTitle, extractSourcePath, findModelSelection, flattenModels, workspaceStateText,
} from '../src/handoff/logic.js'
import { launchHandoff, refreshSummaryTitle } from '../src/handoff/handoff.js'

const human = (text, kind = 'user') => ({ type: 'user/message', data: { source: { kind }, content: [{ type: 'text', text }] } })
const assistant = (blocks) => ({ type: 'assistant/message', data: { message: { content: blocks } } })

test('contentText joins only visible text blocks', () => {
  assert.equal(contentText([{ type: 'reasoning', text: 'hidden' }, { type: 'text', text: 'one' }, { type: 'tool-call' }, { type: 'text', text: 'two' }]), 'one\n\ntwo')
})

test('extractLatestFromEntries ignores runtime context and finds the last real instruction and report', () => {
  const entries = [
    { type: 'event', event: human('old instruction') },
    { type: 'event', event: assistant([{ type: 'text', text: 'old report' }]) },
    { type: 'event', event: human('latest instruction') },
    { type: 'event', event: human('<system-reminder>not human</system-reminder>', 'runtime-context') },
    { type: 'event', event: assistant([{ type: 'reasoning', text: 'thought' }, { type: 'text', text: 'latest progress' }, { type: 'tool-call', name: 'x' }]) },
    { type: 'event', event: assistant([{ type: 'reasoning', text: 'later thought' }]) },
    { type: 'transient', event: { type: 'assistant/live-chunk', data: {} } },
  ]
  assert.deepEqual(extractLatestFromEntries(entries), { latestInstruction: 'latest instruction', latestReport: 'latest progress' })
})

test('extractSourcePath reads the DSH Session file fenced block exactly', () => {
  const md = '# Title\n\nSession file:\n\n````text\n/Users/a/session.v4.jsonl.zstd\n````\n\nbody'
  assert.equal(extractSourcePath(md), '/Users/a/session.v4.jsonl.zstd')
  assert.equal(extractMarkdownTitle(md), 'Title')
  assert.equal(extractSourcePath('# No path'), '')
})

test('buildHandoffPrompt latest keeps only the latest state and the record path', () => {
  const prompt = buildHandoffPrompt({
    mode: 'latest', sessionTitle: 'Original', sessionId: 'session-1', workspaceTitle: 'proj', workspacePath: '/work/proj',
    sessionTitles: ['Original', 'Other'], sourcePath: '/records/session-1.jsonl.zstd',
    latestInstruction: 'do the thing', latestReport: 'the earlier steps are done', transcript: 'OLD HISTORY MUST NOT APPEAR',
  })
  assert.match(prompt, /do the thing/)
  assert.match(prompt, /the earlier steps are done/)
  assert.match(prompt, /\/records\/session-1\.jsonl\.zstd/)
  assert.match(prompt, /工作区：proj/)
  assert.doesNotMatch(prompt, /OLD HISTORY MUST NOT APPEAR/)
})

test('buildHandoffPrompt full embeds the whole transcript', () => {
  const prompt = buildHandoffPrompt({
    mode: 'full', sessionTitle: 'Original', sessionId: 'session-1', workspaceTitle: 'proj', workspacePath: '/work/proj',
    sourcePath: '/records/session-1.jsonl.zstd', transcript: '# Original\n\n> old request\n\nold answer',
  })
  assert.match(prompt, /<原会话完整记录>[\s\S]*old request[\s\S]*old answer[\s\S]*<\/原会话完整记录>/)
  assert.match(prompt, /请先从头到尾阅读/)
})

test('workspaceStateText stays concise and directs the new agent to real files instead of unrelated session titles', () => {
  const text = workspaceStateText({ workspaceTitle: 'proj', workspacePath: '/work/proj', sessionTitles: ['Unrelated old conversation'] })
  assert.match(text, /工作区：proj/)
  assert.match(text, /路径：\/work\/proj/)
  assert.match(text, /实际文件/)
  assert.doesNotMatch(text, /Unrelated old conversation/)
})

test('model helpers expose group choices, lookup, reasoning labels', () => {
  const model = { id: 'flash', name: 'Flash 1214', reasoning: { defaultEffort: 'high', efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } }
  const groups = [{ id: 'provider', name: 'Provider', models: [model] }]
  assert.deepEqual(flattenModels(groups).map(c => [c.provider, c.modelId]), [['provider', 'flash']])
  assert.equal(findModelSelection(groups, { provider: 'provider', model: 'flash' }).model, model)
  assert.equal(findModelSelection(groups, { provider: 'x', model: 'missing' }), null)
  assert.equal(defaultEffortOf(model), 'high')
  assert.equal(effortNameOf(model, 'high'), 'High')
  assert.equal(effortNameOf(model, 'unknown'), 'unknown')
})

test('launchHandoff leaves the new session title to DSH context summarization', async () => {
  const calls = []
  const actions = []
  const session = {
    rename: async (title) => { calls.push(['rename', title]); return { ok: true } },
    prompt: async (content, mode) => { actions.push(['prompt', content, mode]); return { ok: true } },
  }
  const reference = {
    ready: Promise.resolve({ session }),
    release: () => { calls.push(['release']) },
  }
  const ctx = {
    sessions: {
      list: { getSnapshot: () => ({ byId: { 'source-1': { projectionValues: { agentPreset: 'ptc' } } } }) },
      create: async (options) => { actions.push(['create', options]); return 'new-1' },
      retain: (id, options) => { actions.push(['retain', id, options]); return reference },
    },
    modelDirectories: {
      directoryFor: (id) => ({
        load: async () => { actions.push(['load', id]) },
        select: async (selection) => { actions.push(['select', selection]); return { ok: true } },
      }),
    },
    uiWorkspace: { openSession: (id) => { actions.push(['openSession', id]) } },
  }
  const newId = await launchHandoff(ctx, 'source-1', {
    workspaceId: 'ws-1', selection: { provider: 'provider', model: 'model', reasoningEffort: 'high' }, prompt: 'handoff context',
  })
  assert.equal(newId, 'new-1')
  assert.deepEqual(actions, [
    ['create', { workspaceId: 'ws-1', agentPreset: 'ptc' }],
    ['retain', 'new-1', { source: 'controllerOperation', connection: true }],
    ['load', 'new-1'],
    ['select', { provider: 'provider', model: 'model', reasoningEffort: 'high' }],
    ['prompt', [{ type: 'text', text: 'handoff context' }], 'queue'],
    ['openSession', 'new-1'],
  ])
  assert.deepEqual(calls, [['release']])
})

test('refreshSummaryTitle asks the host for a provider-generated context summary', async () => {
  const requests = []
  const waits = []
  const title = await refreshSummaryTitle('new-1', {
    wait: async (ms) => { waits.push(ms) },
    request: async (url, init) => {
      requests.push({ url, init })
      return { ok: true, status: 200, json: async () => ({ ok: true, title: '交接会话摘要标题', source: 'provider', skipped: false }) }
    },
  })
  assert.equal(title, '交接会话摘要标题')
  assert.deepEqual(waits, [])
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'api/dsh-tab-workspace/handoff-title-refresh')
  assert.equal(requests[0].init.method, 'POST')
  assert.deepEqual(requests[0].init.headers, { 'content-type': 'application/json', 'x-dsh-tab-workspace-action': 'refresh-title' })
  assert.deepEqual(JSON.parse(requests[0].init.body), { sessionId: 'new-1' })
})

test('refreshSummaryTitle retries transient failures and stops on refused access', async () => {
  let attempts = 0
  const waits = []
  const title = await refreshSummaryTitle('new-2', {
    attempts: 3,
    wait: async (ms) => { waits.push(ms) },
    request: async () => {
      attempts += 1
      if (attempts === 1) throw new Error('host restarting')
      if (attempts === 2) return { ok: false, status: 503, json: async () => ({ ok: false, code: 'summary_not_ready' }) }
      return { ok: true, status: 200, json: async () => ({ ok: true, title: '重试后的摘要标题', source: 'provider' }) }
    },
  })
  assert.equal(title, '重试后的摘要标题')
  assert.equal(attempts, 3)
  assert.equal(waits.length, 2)

  let denied = 0
  const none = await refreshSummaryTitle('new-3', {
    wait: async () => {},
    request: async () => { denied += 1; return { ok: false, status: 403, json: async () => ({ ok: false, code: 'owner_required' }) } },
  })
  assert.equal(none, '')
  assert.equal(denied, 1)
})
