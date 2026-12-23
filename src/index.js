/**
 * Client entry for the DSH tab workspace plugin.
 *
 * Registers one defensive overlay strip and one optional conversation-header
 * action group. Both use only plugin-owned UI; the context runtime holds the
 * logical context state and talks to DSH through fail-soft service reads.
 */
import { createTabWorkspaceRuntime } from './controller.js';
import { NS, zh, en } from './i18n.js';
import { TabWorkspaceSlot, ConversationHeaderActions } from './view.js';
import { apply as applyHandoffClient } from './handoff/client.jsx';

export const inject = ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'uiSession.sessionStatus', 'sidebarRight', 'sidebarRightTabs', 'shortcuts', 'uiWorkspace', 'modelDirectories'];

/** @param {any} ctx */
export function apply(ctx) {
  ctx.effect(function () { return ctx.locale.register(NS, { zh: zh, en: en }); }, 'tab-workspace: dictionaries');
  let runtime = null;
  try { runtime = createTabWorkspaceRuntime(ctx); } catch (error) {
    try { console.warn('[dsh-tab-workspace] context workspace disabled: runtime unavailable', error); } catch (ignored) {}
    return;
  }
  ctx.effect(function () { return runtime.start(); }, 'tab-workspace: context tracking');
  try {
    ctx.slots.inject('shell.overlay', function () {
      return ctx.slots.register({
        name: 'shell.overlay',
        id: 'tab-workspace-bar',
        order: 100,
        locale: NS,
        inject: function () { return { tabWorkspaceRuntime: runtime }; }
      }, TabWorkspaceSlot);
    });
    ctx.effect(function () { return ctx.slots.inject('conversation.session.header.actions', function () {
      return ctx.slots.register({
        name: 'conversation.session.header.actions',
        id: 'tab-workspace-context-actions',
        order: 100,
        locale: NS,
        inject: function (sessionId) { return { sessionId: sessionId, tabWorkspaceRuntime: runtime }; }
      }, ConversationHeaderActions);
    }); }, 'tab-workspace: conversation header actions');
  } catch (error) {
    try { console.warn('[dsh-tab-workspace] some slot contributions unavailable', error); } catch (ignored) {}
  }
  try {
    applyHandoffClient(ctx);
  } catch (error) {
    try { console.warn('[dsh-tab-workspace] handoff UI unavailable', error); } catch (ignored) {}
  }
}
