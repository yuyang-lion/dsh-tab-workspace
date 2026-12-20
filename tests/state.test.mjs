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
  closeOtherTabs,
  closeTabsToRight,
  reorderTabs,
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

test('openPanel bounds runtime growth by evicting the oldest closable panel', () => {
  let tabs = [CONVERSATION];
  for (let i = 1; i < MAX_TABS; i += 1) tabs = openPanel(tabs, 'panel-' + i);
  assert.equal(tabs.length, MAX_TABS);
  const before = tabs;
  const next = openPanel(tabs, 'newest');
  assert.equal(next.length, MAX_TABS);
  assert.equal(next[0], CONVERSATION);
  assert.equal(next.includes('panel-1'), false, 'oldest panel is evicted');
  assert.equal(next.includes('newest'), true, 'newly selected panel stays represented');
  assert.deepEqual(tabs, before, 'input array is not mutated');
  assert.deepEqual(openPanel([CONVERSATION, 'alpha', 'beta'], 'gamma', 3), [CONVERSATION, 'beta', 'gamma']);
  assert.deepEqual(openPanel([CONVERSATION, 'alpha'], 'beta', 2), [CONVERSATION, 'beta']);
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


test('reorderTabs moves panel tabs around the pinned Chat tab', () => {
  const tabs = [CONVERSATION, 'a', 'b', 'c'];
  assert.deepEqual(reorderTabs(tabs, 'c', 'b', false), [CONVERSATION, 'a', 'c', 'b']);
  assert.deepEqual(reorderTabs(tabs, 'a', 'c', true), [CONVERSATION, 'b', 'c', 'a']);
  assert.deepEqual(reorderTabs(tabs, 'b', null, false), [CONVERSATION, 'a', 'c', 'b']);
  assert.deepEqual(reorderTabs(tabs, 'c', CONVERSATION, true), [CONVERSATION, 'c', 'a', 'b']);
  assert.deepEqual(reorderTabs(tabs, 'a', 'a', false), tabs);
  assert.deepEqual(reorderTabs(tabs, CONVERSATION, 'c', true), tabs);
  assert.deepEqual(reorderTabs(tabs, 'a', 'missing', false), tabs);
  assert.deepEqual(reorderTabs(tabs, 'a', 'b', false), tabs);
  assert.deepEqual(tabs, [CONVERSATION, 'a', 'b', 'c']);
});

test('closeOtherTabs keeps Chat, the context tab and selects it when needed', () => {
  const tabs = [CONVERSATION, 'a', 'b', 'c'];
  assert.deepEqual(closeOtherTabs(tabs, 'b', 'a'), { tabs: [CONVERSATION, 'a'], active: 'a', select: 'a', closed: ['b', 'c'] });
  assert.deepEqual(closeOtherTabs(tabs, 'a', 'a'), { tabs: [CONVERSATION, 'a'], active: 'a', select: null, closed: ['b', 'c'] });
  assert.deepEqual(closeOtherTabs(tabs, 'b', CONVERSATION), { tabs: [CONVERSATION], active: CONVERSATION, select: CONVERSATION, closed: ['a', 'b', 'c'] });
  assert.equal(closeOtherTabs(tabs, 'a', 'missing'), null);
  assert.equal(closeOtherTabs([CONVERSATION, 'a'], 'a', 'a'), null);
  assert.equal(closeOtherTabs([CONVERSATION], CONVERSATION, CONVERSATION), null);
});

test('closeTabsToRight removes the suffix and moves selection when its tab closes', () => {
  const tabs = [CONVERSATION, 'a', 'b', 'c'];
  assert.deepEqual(closeTabsToRight(tabs, 'c', 'a'), { tabs: [CONVERSATION, 'a'], active: 'a', select: 'a', closed: ['b', 'c'] });
  assert.deepEqual(closeTabsToRight(tabs, 'a', 'a'), { tabs: [CONVERSATION, 'a'], active: 'a', select: null, closed: ['b', 'c'] });
  assert.deepEqual(closeTabsToRight(tabs, 'b', 'b'), { tabs: [CONVERSATION, 'a', 'b'], active: 'b', select: null, closed: ['c'] });
  assert.equal(closeTabsToRight(tabs, 'c', 'c'), null);
  assert.deepEqual(closeTabsToRight(tabs, 'c', CONVERSATION), { tabs: [CONVERSATION], active: CONVERSATION, select: CONVERSATION, closed: ['a', 'b', 'c'] });
  assert.equal(closeTabsToRight(tabs, 'a', 'missing'), null);
});
