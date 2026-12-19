import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONVERSATION,
  MAX_TABS,
  normalizeTabs,
  parseStored,
  serializeState,
  openPanel,
  closePanel,
  pruneToLive,
  resolveRestore,
  resolveLabel
} from '../src/state.js';

test('normalizeTabs pins conversation first and removes invalid or duplicate entries', () => {
  assert.deepEqual(normalizeTabs(null), [CONVERSATION]);
  assert.deepEqual(normalizeTabs('not-an-array'), [CONVERSATION]);
  assert.deepEqual(normalizeTabs(['alpha', CONVERSATION, 'alpha', '', 42, null, 'beta']), [CONVERSATION, 'alpha', 'beta']);
  assert.equal(normalizeTabs(['a', 'b', 'c', 'd'], 3).length, 3);
  assert.deepEqual(normalizeTabs(['a', 'b', 'c', 'd'], 3), [CONVERSATION, 'a', 'b']);
  assert.equal(MAX_TABS > 1, true);
});

test('parseStored recovers from corrupt and hostile values without throwing', () => {
  assert.deepEqual(parseStored(null), { tabs: [CONVERSATION], active: CONVERSATION });
  assert.deepEqual(parseStored('{ not json'), { tabs: [CONVERSATION], active: CONVERSATION });
  assert.deepEqual(parseStored('[]'), { tabs: [CONVERSATION], active: CONVERSATION });
  assert.deepEqual(parseStored(JSON.stringify({ tabs: ['alpha', 'alpha', 7], active: 'alpha' })), { tabs: [CONVERSATION, 'alpha'], active: 'alpha' });
  assert.deepEqual(parseStored({ tabs: ['alpha', 'beta'], active: 'missing' }), { tabs: [CONVERSATION, 'alpha', 'beta'], active: CONVERSATION });
  assert.deepEqual(parseStored({ tabs: ['alpha'], active: CONVERSATION }), { tabs: [CONVERSATION, 'alpha'], active: CONVERSATION });
});

test('serializeState round-trips and never persists an out-of-list active id', () => {
  const raw = serializeState([CONVERSATION, 'alpha', 'beta'], 'beta');
  assert.deepEqual(JSON.parse(raw), { tabs: [CONVERSATION, 'alpha', 'beta'], active: 'beta' });
  assert.deepEqual(parseStored(raw), { tabs: [CONVERSATION, 'alpha', 'beta'], active: 'beta' });
  assert.deepEqual(JSON.parse(serializeState([CONVERSATION, 'alpha'], 'other')), { tabs: [CONVERSATION, 'alpha'], active: CONVERSATION });
});

test('openPanel appends each panel once and ignores the pinned/invalid ids', () => {
  const start = [CONVERSATION];
  const added = openPanel(start, 'alpha');
  assert.deepEqual(added, [CONVERSATION, 'alpha']);
  assert.notEqual(added, start);
  assert.equal(openPanel(added, 'alpha'), added);
  assert.equal(openPanel(added, CONVERSATION), added);
  assert.equal(openPanel(added, ''), added);
});

test('closePanel removes inactive tabs without changing the selection', () => {
  const result = closePanel([CONVERSATION, 'alpha', 'beta'], 'alpha', 'beta');
  assert.deepEqual(result, { tabs: [CONVERSATION, 'alpha'], active: 'alpha', select: null });
});

test('closePanel selects the right neighbour, then the left, then conversation', () => {
  assert.deepEqual(closePanel([CONVERSATION, 'alpha', 'beta', 'gamma'], 'beta', 'beta'), {
    tabs: [CONVERSATION, 'alpha', 'gamma'], active: 'gamma', select: 'gamma'
  });
  assert.deepEqual(closePanel([CONVERSATION, 'alpha', 'beta'], 'beta', 'beta'), {
    tabs: [CONVERSATION, 'alpha'], active: 'alpha', select: 'alpha'
  });
  assert.deepEqual(closePanel([CONVERSATION, 'alpha'], 'alpha', 'alpha'), {
    tabs: [CONVERSATION], active: CONVERSATION, select: CONVERSATION
  });
});

test('closePanel refuses the pinned conversation tab and unknown ids', () => {
  assert.equal(closePanel([CONVERSATION, 'alpha'], 'alpha', CONVERSATION), null);
  assert.equal(closePanel([CONVERSATION, 'alpha'], 'alpha', 'missing'), null);
  assert.equal(closePanel([CONVERSATION], CONVERSATION, CONVERSATION), null);
});

test('pruneToLive drops unregistered panels and falls back to conversation', () => {
  const tabs = [CONVERSATION, 'alpha', 'beta', 'gamma'];
  const live = new Set(['alpha', 'gamma']);
  assert.deepEqual(pruneToLive(tabs, 'alpha', live), { tabs: [CONVERSATION, 'alpha', 'gamma'], active: 'alpha' });
  assert.deepEqual(pruneToLive(tabs, 'beta', live), { tabs: [CONVERSATION, 'alpha', 'gamma'], active: CONVERSATION });
  const nothingLive = pruneToLive(tabs, 'gamma', new Set());
  assert.deepEqual(nothingLive, { tabs: [CONVERSATION], active: CONVERSATION });
});

test('resolveRestore restores only a still-open saved panel from a conversation start', () => {
  assert.equal(resolveRestore([CONVERSATION, 'alpha'], 'alpha', CONVERSATION), 'alpha');
  assert.equal(resolveRestore([CONVERSATION, 'alpha'], 'alpha', 'beta'), null);
  assert.equal(resolveRestore([CONVERSATION, 'alpha'], 'beta', CONVERSATION), null);
  assert.equal(resolveRestore([CONVERSATION, 'alpha'], CONVERSATION, CONVERSATION), null);
  assert.equal(resolveRestore([CONVERSATION, 'alpha'], null, CONVERSATION), null);
});

test('resolveLabel accepts strings and thunks and survives a throwing label', () => {
  assert.equal(resolveLabel(' Plugins '), ' Plugins ');
  assert.equal(resolveLabel(() => '插件'), '插件');
  assert.equal(resolveLabel(() => { throw new Error('boom'); }), '');
  assert.equal(resolveLabel(''), '');
  assert.equal(resolveLabel(null), '');
  assert.equal(resolveLabel(() => '   '), '');
});
