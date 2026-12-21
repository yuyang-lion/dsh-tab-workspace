import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_TAB, LEGACY_STORAGE_KEY, MAX_CHILDREN, MAX_CLOSED_PER_CONTEXT, MAX_PERSISTED_CONTEXTS, STORAGE_KEY,
  activateContext, addChild, closeChild, closeOtherChildren, closeRightChildren, conversationKey,
  createWorkspaceState, ensureContext, getLayout, panelKey, panelTabId, parseContextKey,
  parseStoredWorkspace, prunePanels, reorderChildren, serializeWorkspace, setActiveTab
} from '../src/state.js';

test('context keys distinguish panel and conversation namespaces and reject malformed ids', () => {
  assert.equal(conversationKey('s-1'), 'conversation:s-1');
  assert.equal(panelKey('plugins'), 'panel:plugins');
  assert.deepEqual(parseContextKey('conversation:s-1'), { kind: 'conversation', id: 's-1' });
  assert.deepEqual(parseContextKey('panel:panel:plugins'), { kind: 'panel', id: 'panel:plugins' });
  for (const bad of [null, undefined, '', 'conversation:', 'panel:', 'other:x', {}, 'x'.repeat(530)]) assert.equal(parseContextKey(bad), null);
  assert.equal(panelTabId('plugins'), 'panel:plugins');
  assert.equal(STORAGE_KEY, 'dsh.tabworkspace.contexts.v1');
  assert.equal(LEGACY_STORAGE_KEY, 'dsh.tabworkspace.v1');
});

test('new contexts start with no children and an implicit base tab', () => {
  const state = createWorkspaceState();
  assert.deepEqual(getLayout(state, 'panel:any'), { children: [], active: BASE_TAB });
  assert.deepEqual(getLayout(activateContext(state, 'panel:plugins'), 'panel:plugins').children, []);
});

test('switching A to B to A restores each layout; re-clicking the same left item returns to root', () => {
  let s = createWorkspaceState();
  s = activateContext(s, 'panel:plugins');
  s = addChild(s, 'panel:plugins', { kind: 'panel', panelId: 'github' }).state;
  assert.equal(getLayout(s, 'panel:plugins').active, 'panel:github');
  s = activateContext(s, 'panel:github');
  assert.equal(s.activeContextKey, 'panel:github');
  assert.equal(getLayout(s, 'panel:github').children.length, 0);
  s = activateContext(s, 'panel:plugins');
  assert.equal(getLayout(s, 'panel:plugins').active, 'panel:github');
  assert.equal(getLayout(s, 'panel:plugins').children.length, 1);
  s = activateContext(s, 'panel:plugins', { resetIfSame: true });
  assert.equal(getLayout(s, 'panel:plugins').active, BASE_TAB);
});

test('conversation identities isolate tabs per session and accept panels plus native children', () => {
  let s = createWorkspaceState();
  s = activateContext(s, 'conversation:s1');
  let added = addChild(s, 'conversation:s1', { kind: 'panel', panelId: 'github' });
  assert.equal(added.added, true);
  s = added.state;
  added = addChild(s, 'conversation:s1', { kind: 'panel', panelId: 'github' });
  assert.equal(added.added, false); assert.equal(added.reason, 'exists');
  s = activateContext(s, 'conversation:s2');
  assert.equal(getLayout(s, 'conversation:s2').children.length, 0);
  s = activateContext(s, 'conversation:s1');
  assert.equal(getLayout(s, 'conversation:s1').children[0].panelId, 'github');
  s = addChild(s, 'conversation:s1', { id: 'tabw:terminal:1', kind: 'terminal', sessionId: 's1' }).state;
  s = addChild(s, 'conversation:s1', { id: 'tabw:terminal:2', kind: 'terminal', sessionId: 's1' }).state;
  assert.equal(getLayout(s, 'conversation:s1').children.length, 3);
  assert.equal(getLayout(s, 'conversation:s1').active, 'tabw:terminal:2');
});

test('an invalid active tab falls back to base on activation and capacity is enforced without eviction', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'panel:p');
  for (let i = 0; i < MAX_CHILDREN; i += 1) s = addChild(s, 'panel:p', { kind: 'panel', panelId: 'p' + i }).state;
  assert.equal(getLayout(s, 'panel:p').children.length, MAX_CHILDREN);
  const over = addChild(s, 'panel:p', { kind: 'panel', panelId: 'overflow' });
  assert.equal(over.added, false); assert.equal(over.reason, 'limit'); assert.equal(over.state, s);
  s = { ...s, contexts: { ...s.contexts, 'panel:p': { ...s.contexts['panel:p'], active: 'missing' } } };
  s = activateContext(s, 'panel:p');
  assert.equal(getLayout(s, 'panel:p').active, BASE_TAB);
  assert.equal(getLayout(s, 'panel:p').children.length, MAX_CHILDREN);
});

test('closing the active child follows right neighbour, left neighbour, then root', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'panel:p');
  for (const id of ['a', 'b', 'c']) s = addChild(s, 'panel:p', { kind: 'panel', panelId: id }).state;
  s = setActiveTab(s, 'panel:p', 'panel:b');
  let r = closeChild(s, 'panel:p', 'panel:b');
  assert.equal(r.active, 'panel:c'); assert.deepEqual(r.state.contexts['panel:p'].children.map(c => c.panelId), ['a', 'c']);
  r = closeChild(r.state, 'panel:p', 'panel:c');
  assert.equal(r.active, 'panel:a');
  r = closeChild(r.state, 'panel:p', 'panel:a');
  assert.equal(r.active, BASE_TAB); assert.equal(getLayout(r.state, 'panel:p').children.length, 0);
  assert.equal(closeChild(r.state, 'panel:p', BASE_TAB), null);
  s = addChild(r.state, 'panel:p', { kind: 'panel', panelId: 'x' }).state; s = addChild(s, 'panel:p', { kind: 'panel', panelId: 'y' }).state; s = setActiveTab(s, 'panel:p', 'panel:y');
  const inactive = closeChild(s, 'panel:p', 'panel:x'); assert.equal(inactive.active, 'panel:y');
});

test('closing others/right stays within the context and never closes the root', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'panel:p');
  for (const id of ['a', 'b', 'c']) s = addChild(s, 'panel:p', { kind: 'panel', panelId: id }).state;
  const right = closeRightChildren(s, 'panel:p', 'panel:a');
  assert.deepEqual(right.state.contexts['panel:p'].children.map(c => c.panelId), ['a']); assert.equal(right.active, 'panel:a');
  assert.equal(closeRightChildren(right.state, 'panel:p', 'panel:a'), null);
  const others = closeOtherChildren(s, 'panel:p', 'panel:b');
  assert.deepEqual(others.state.contexts['panel:p'].children.map(c => c.panelId), ['b']); assert.equal(others.active, 'panel:b'); assert.equal(others.closed.length, 2);
  const all = closeOtherChildren(s, 'panel:p', BASE_TAB);
  assert.equal(all.active, BASE_TAB); assert.equal(getLayout(all.state, 'panel:p').children.length, 0);
});

test('reorder only moves children; dropping on base inserts first and root is never a moved tab', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'panel:p');
  for (const id of ['a', 'b', 'c']) s = addChild(s, 'panel:p', { kind: 'panel', panelId: id }).state;
  assert.deepEqual(getLayout(reorderChildren(s, 'panel:p', 'panel:c', 'panel:a', false), 'panel:p').children.map(c => c.panelId), ['c', 'a', 'b']);
  assert.deepEqual(getLayout(reorderChildren(s, 'panel:p', 'panel:c', BASE_TAB, true), 'panel:p').children.map(c => c.panelId), ['c', 'a', 'b']);
  assert.equal(reorderChildren(s, 'panel:p', BASE_TAB, 'panel:a', false), s);
  assert.equal(reorderChildren(s, 'panel:p', 'panel:a', 'panel:a', false), s);
  assert.equal(getLayout(reorderChildren(s, 'panel:p', 'panel:c', 'panel:a', false), 'panel:p').active, 'panel:c');
});

test('prune removes only unavailable panel children and falls back to base when active disappears', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'panel:p');
  s = addChild(s, 'panel:p', { kind: 'panel', panelId: 'a' }).state; s = addChild(s, 'panel:p', { id: 'tabw:terminal:1', kind: 'terminal' }).state;
  const pruned = prunePanels(s, new Set());
  assert.equal(pruned.changed, true);
  assert.deepEqual(getLayout(pruned.state, 'panel:p').children.map(c => c.kind), ['terminal']);
  assert.equal(getLayout(pruned.state, 'panel:p').active, 'tabw:terminal:1');
  const pruned2 = prunePanels(pruned.state, new Set());
  assert.equal(pruned2.changed, false); assert.equal(pruned2.state, pruned.state);
});

test('serialization writes only schema-1 panel fields, strips native tabs and saves native-active as base', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'conversation:s1');
  s = addChild(s, 'conversation:s1', { kind: 'panel', panelId: 'github' }).state;
  s = addChild(s, 'conversation:s1', { id: 'tabw:browser:1', kind: 'browser', sessionId: 's1' }).state;
  const json = serializeWorkspace(s); const obj = JSON.parse(json);
  assert.equal(obj.schema, 1); assert.equal(obj.lastContext, 'conversation:s1');
  assert.deepEqual(obj.contexts['conversation:s1'], { tabs: [{ id: 'panel:github', kind: 'panel', panelId: 'github' }], active: 'base' });
  assert.equal(json.includes('tabw:'), false); assert.equal(json.includes('sessionId'), false);
  assert.equal(json.includes('displayTitle'), false);
  s = addChild(s, 'conversation:s1', { kind: 'panel', panelId: 'github' }).state;
  s = setActiveTab(s, 'conversation:s1', 'panel:github');
  assert.equal(JSON.parse(serializeWorkspace(s)).contexts['conversation:s1'].active, 'panel:github');
});

test('serialization bounds persisted contexts by recency but keeps live-only native contexts only in memory', () => {
  let s = createWorkspaceState(); s = activateContext(s, 'conversation:native-only');
  s = addChild(s, 'conversation:native-only', { id: 'tabw:terminal:1', kind: 'terminal' }).state;
  for (let i = 0; i < MAX_PERSISTED_CONTEXTS + 8; i += 1) {
    s = activateContext(s, 'panel:p' + i); s = addChild(s, 'panel:p' + i, { kind: 'panel', panelId: 'x' + i }).state;
  }
  const obj = JSON.parse(serializeWorkspace(s));
  assert.equal(Object.keys(obj.contexts).length, MAX_PERSISTED_CONTEXTS);
  assert.equal('conversation:native-only' in obj.contexts, false);
  assert.equal('panel:p0' in obj.contexts, false);
  assert.equal('panel:p' + (MAX_PERSISTED_CONTEXTS + 7) in obj.contexts, true);
});

test('storage parsing tolerates corrupt/future data, deduplicates, caps and ignores native tabs', () => {
  for (const bad of [null, '', 'not json', [], { schema: 2, contexts: {} }, { schema: 1, contexts: [] }, { schema: 1, contexts: { bad: {} } }]) {
    assert.deepEqual(parseStoredWorkspace(bad), createWorkspaceState());
  }
  const raw = JSON.stringify({ schema: 1, lastContext: 'panel:plugins', contexts: {
    'panel:plugins': { tabs: [{ id: 'x', kind: 'panel', panelId: 'github' }, { id: 'y', kind: 'panel', panelId: 'github' }, { id: 'tabw:terminal:1', kind: 'terminal' }, null, { kind: 'panel', panelId: '' }], active: 'bad-id' },
    'bad-context': { tabs: [{ kind: 'panel', panelId: 'x' }], active: 'base' },
    'conversation:s1': { tabs: [], active: 'base' }
  } });
  const parsed = parseStoredWorkspace(raw);
  assert.deepEqual(Object.keys(parsed.contexts), ['panel:plugins']);
  assert.equal(parsed.activeContextKey, 'panel:plugins');
  assert.deepEqual(parsed.contexts['panel:plugins'].children, [{ id: 'panel:github', kind: 'panel', panelId: 'github' }]);
  assert.equal(parsed.contexts['panel:plugins'].active, BASE_TAB);
});

test('random operation sequences preserve the core invariants', () => {
  let seed = 123456789; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const keys = ['panel:a', 'panel:b', 'conversation:s1', 'conversation:s2'];
  let s = createWorkspaceState();
  for (let step = 0; step < 800; step += 1) {
    const key = keys[Math.floor(rand() * keys.length)]; const op = Math.floor(rand() * 7);
    if (op === 0) s = activateContext(s, key, { resetIfSame: rand() > 0.5 });
    else if (op === 1) { s = ensureContext(s, key); s = setActiveTab(s, key, 'panel:' + ['a', 'b', 'c'][Math.floor(rand() * 3)]); }
    else if (op === 2) s = ensureContext(s, key).contexts[key] ? addChild(s, key, { kind: 'panel', panelId: ['a', 'b', 'c', 'd'][Math.floor(rand() * 4)] }).state : s;
    else if (op === 3) { s = ensureContext(s, key); const kids = getLayout(s, key).children; if (kids.length) { const r = closeChild(s, key, kids[Math.floor(rand() * kids.length)].id); if (r) s = r.state; } }
    else if (op === 4) { s = ensureContext(s, key); const kids = getLayout(s, key).children; if (kids.length) s = setActiveTab(s, key, kids[Math.floor(rand() * kids.length)].id) || s; }
    else if (op === 5) { s = ensureContext(s, key); const kids = getLayout(s, key).children; if (kids.length > 1) s = reorderChildren(s, key, kids[Math.floor(rand() * kids.length)].id, kids[Math.floor(rand() * kids.length)].id, rand() > 0.5); }
    else { s = ensureContext(s, key); const kids = getLayout(s, key).children; if (kids.length) { const r = closeOtherChildren(s, key, kids[Math.floor(rand() * kids.length)].id); if (r) s = r.state; } }
    for (const k of Object.keys(s.contexts)) {
      const l = getLayout(s, k); assert.ok(l.children.length <= MAX_CHILDREN);
      assert.equal(new Set(l.children.map(c => c.id)).size, l.children.length);
      if (l.active !== BASE_TAB) assert.ok(l.children.some(c => c.id === l.active));
      const stored = parseStoredWorkspace(serializeWorkspace({ ...s, activeContextKey: k }));
      for (const sk of Object.keys(stored.contexts)) for (const c of stored.contexts[sk].children) assert.equal(c.kind, 'panel');
    }
  }
});
