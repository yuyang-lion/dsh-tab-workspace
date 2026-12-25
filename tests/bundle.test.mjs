import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
function loadBundle() { let registered = null; const window = { __ModuleLoader__: { load(definition) { registered = definition; } } }; new Function('window', source)(window); return registered; }
function minimalReact() { return { Component: class Component { constructor(props) { this.props = props; this.state = {}; } }, Fragment: 'Fragment', createElement() { return null; }, useRef() { return { current: null }; }, useState(value) { return [typeof value === 'function' ? value() : value, function () {}]; }, useEffect() {}, useLayoutEffect() {}, useCallback(fn) { return fn; }, useSyncExternalStore(subscribe, getSnapshot) { return getSnapshot(); } }; }

test('built client registers a module-table factory under the public package name', () => {
  const definition = loadBundle(); assert.equal(definition.id, 'dsh-tab-workspace'); assert.equal(typeof definition.factory, 'function');
  const plugin = definition.factory(function (id) { if (id === 'react') return minimalReact(); if (id === 'react-dom') return { createPortal(node) { return node; } }; throw new Error('unexpected external import: ' + id); });
  assert.equal(typeof plugin.apply, 'function');
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'sidebarRight', 'sidebarRightTabs', 'shortcuts', 'uiWorkspace', 'modelDirectories', 'uiConversation']);
  assert.equal(plugin.inject.includes('uiSession:sessionStatus') || plugin.inject.includes('uiSession.sessionStatus'), false, 'both version-specific session-status names are optional, never required');
});

test('apply registers the overlay and the native conversation header action group using one runtime', () => {
  const definition = loadBundle();
  const plugin = definition.factory(function (id) { if (id === 'react') return minimalReact(); if (id === 'react-dom') return { createPortal(node) { return node; } }; throw new Error('unexpected external import: ' + id); });
  const effects = []; const registered = []; const injections = []; let dictionaries = 0;
  const ctx = {
    effect(callback) { const off = callback(); if (typeof off === 'function') effects.push(off); },
    get(name) { if (name === 'sidebarRightTabs' || name === 'webTerminals' || name === 'shortcuts') return undefined; return undefined; },
    locale: { register() { dictionaries += 1; return function () {}; }, subscribe() { return function () {}; } },
    layout: { panelInfo: { getSnapshot() { return { activePanelId: null }; }, subscribe() { return function () {}; } }, selectPanel() {} },
    slots: {
      inject(name, callback) { injections.push(name); const off = callback(); return typeof off === 'function' ? off : function () {}; },
      register(options, component) { registered.push({ options, component }); return function () {}; },
      subscribe() { return function () {}; }, entriesOfSlot() { return []; }
    }
  };
  plugin.apply(ctx);
  assert.equal(dictionaries, 2);
  assert.deepEqual(injections, ['shell.overlay', 'conversation.session.header.actions', 'shell.overlay', 'conversation.chat.node', 'conversation.session.header.utilities']);
  assert.deepEqual(registered.map(r => r.options.name), ['shell.overlay', 'conversation.session.header.actions', 'shell.overlay', 'conversation.chat.node', 'conversation.session.header.utilities']);
  assert.equal(registered[0].options.id, 'tab-workspace-bar'); assert.equal(registered[1].options.id, 'tab-workspace-context-actions'); assert.equal(registered[2].options.id, 'tab-workspace-overview'); assert.equal(registered[3].options.key, 'handoff-return'); assert.equal(registered[4].options.id, 'tab-workspace-handoff-action');
  assert.equal(registered[0].options.locale, 'tabWorkspace'); assert.equal(registered[1].options.locale, 'tabWorkspace'); assert.equal(registered[2].options.locale, 'tabWorkspace'); assert.equal(registered[3].options.locale, 'tabWorkspaceHandoff'); assert.equal(registered[4].options.locale, 'tabWorkspaceHandoff');
  assert.equal(registered[1].options.order, 100); assert.equal(registered[2].options.order, 110); assert.equal(registered[4].options.order, 100);
  const overlayProps = registered[0].options.inject(); const headerProps = registered[1].options.inject('session-main');
  assert.equal(typeof overlayProps.tabWorkspaceRuntime.subscribe, 'function');
  assert.equal(overlayProps.tabWorkspaceRuntime, headerProps.tabWorkspaceRuntime); assert.equal(headerProps.sessionId, 'session-main');
  for (const off of effects.splice(0).reverse()) off();
});
