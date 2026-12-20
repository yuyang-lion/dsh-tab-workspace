import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function loadBundle() {
  let registered = null;
  const window = { __ModuleLoader__: { load(definition) { registered = definition; } } };
  new Function('window', source)(window);
  return registered;
}

function minimalReact() {
  return {
    Component: class Component { constructor(props) { this.props = props; this.state = {}; } },
    Fragment: 'Fragment',
    createElement: function () { return null; },
    useRef: function () { return { current: null }; },
    useState: function (value) { return [typeof value === 'function' ? value() : value, function () {}]; },
    useEffect: function () {},
    useLayoutEffect: function () {},
    useSyncExternalStore: function (subscribe, getSnapshot) { return getSnapshot(); }
  };
}

test('built client registers a module-table factory under the public package name', () => {
  const definition = loadBundle();
  assert.equal(definition.id, 'dsh-tab-workspace');
  assert.equal(typeof definition.factory, 'function');
  const plugin = definition.factory(function (id) {
    if (id === 'react') return minimalReact();
    throw new Error('unexpected external import: ' + id);
  });
  assert.equal(typeof plugin.apply, 'function');
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'uiSession.sessionStatus', 'sidebarRight', 'sidebarRightTabs', 'shortcuts']);
});

test('apply contributes exactly one locale dictionary and one shell.overlay bar entry', () => {
  const definition = loadBundle();
  const plugin = definition.factory(function (id) {
    if (id === 'react') return minimalReact();
    throw new Error('unexpected external import: ' + id);
  });
  const effects = [];
  const registered = [];
  let injected = null;
  const ctx = {
    effect(callback) { const off = callback(); if (typeof off === 'function') effects.push(off); },
    locale: {
      register: function () { return function () {}; },
      subscribe: function () { return function () {}; }
    },
    slots: {
      inject(name, callback) { injected = { name, off: callback() }; },
      register(options, component) { registered.push({ options, component }); return function () {}; },
      subscribe() { return function () {}; },
      entriesOfSlot() { return []; }
    },
    layout: {
      panelInfo: { getSnapshot() { return { activePanelId: null }; }, subscribe() { return function () {}; } },
      selectPanel() {}
    }
  };
  plugin.apply(ctx);
  assert.equal(injected.name, 'shell.overlay');
  assert.equal(registered.length, 1);
  assert.equal(registered[0].options.name, 'shell.overlay');
  assert.equal(registered[0].options.id, 'tab-workspace-bar');
  assert.equal(registered[0].options.locale, 'tabWorkspace');
  const injectedProps = registered[0].options.inject();
  assert.equal(typeof injectedProps.tabWorkspaceRuntime.subscribe, 'function');
  for (const off of effects) off();
});
