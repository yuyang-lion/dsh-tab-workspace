/**
 * Client entry for the DSH tab workspace plugin.
 *
 * DSH loads this file through the Web client module table. Its build wrapper
 * registers the factory below under the package name; the exported Cordis
 * plugin body injects layout, slot, locale, session catalog, session-status and
 * sidebar/shortcut services and contributes one always-mounted overlay entry.
 */
import { createTabWorkspaceRuntime } from './controller.js';
import { NS, zh, en } from './i18n.js';
import { TabWorkspaceSlot } from './view.js';

export const inject = ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'uiSession.sessionStatus', 'sidebarRight', 'sidebarRightTabs', 'shortcuts'];

/** @param {any} ctx */
export function apply(ctx) {
  ctx.effect(function () { return ctx.locale.register(NS, { zh: zh, en: en }); }, 'tab-workspace: dictionaries');

  const runtime = createTabWorkspaceRuntime(ctx);
  ctx.effect(function () { return runtime.start(); }, 'tab-workspace: panel tracking');

  ctx.slots.inject('shell.overlay', function () {
    return ctx.slots.register({
      name: 'shell.overlay',
      id: 'tab-workspace-bar',
      order: 100,
      locale: NS,
      inject: function () { return { tabWorkspaceRuntime: runtime }; }
    }, TabWorkspaceSlot);
  });
}
