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
import { WorkbenchOverviewSlot } from './overview/Overview.jsx';
import { apply as applyHandoffClient } from './handoff/client.jsx';

export const inject = ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'sidebarRight', 'sidebarRightTabs', 'shortcuts', 'uiWorkspace', 'modelDirectories', 'uiConversation'];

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
    // DSH 0.4 renamed this optional provider from `uiSession.sessionStatus` to
    // `uiSession:sessionStatus`. Do not put either key into the required inject
    // list: both child fibers are optional and refresh the runtime when the
    // matching provider becomes available.
    if (typeof ctx.inject === 'function' && typeof runtime.refreshSessionStatusSource === 'function') {
      for (const key of ['uiSession:sessionStatus', 'uiSession.sessionStatus']) {
        ctx.inject([key], function () {
          try { runtime.refreshSessionStatusSource(); } catch (error) {}
        });
      }
    }
  } catch (error) { try { console.warn('[dsh-tab-workspace] optional session-status injection unavailable', error); } catch (ignored) {} }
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
    ctx.effect(function () { return ctx.slots.inject('shell.overlay', function () {
      return ctx.slots.register({
        name: 'shell.overlay',
        id: 'tab-workspace-overview',
        order: 110,
        locale: NS,
        inject: function () {
          const catalog = ctx.shortcuts && ctx.shortcuts.catalog && typeof ctx.shortcuts.catalog.subscribe === 'function' ? ctx.shortcuts.catalog : null;
          return { tabWorkspaceRuntime: runtime, shortcutCatalog: catalog };
        }
      }, WorkbenchOverviewSlot);
    }); }, 'tab-workspace: workbench overview');
  } catch (error) {
    try { console.warn('[dsh-tab-workspace] some slot contributions unavailable', error); } catch (ignored) {}
  }
  try {
    if (ctx.shortcuts && typeof ctx.shortcuts.register === 'function') {
      let overviewLabel = function () { return 'Workbench overview'; };
      try { const bound = ctx.locale && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null; if (bound) overviewLabel = function () { return bound('overviewOpen'); }; } catch (error) {}
      ctx.effect(function () {
        return ctx.shortcuts.register({
          id: 'tab-workspace.overview',
          label: overviewLabel,
          aliases: ['workbench overview', 'overview tabs', 'search tabs'],
          defaults: {
            'desktop:macos': { code: 'KeyK', modifiers: ['primary', 'shift'] },
            'desktop:windows': { code: 'KeyK', modifiers: ['primary', 'shift'] },
            'desktop:linux': { code: 'KeyK', modifiers: ['primary', 'shift'] },
            'web:macos': { code: 'KeyK', modifiers: ['primary', 'shift'] },
            'web:windows': { code: 'KeyK', modifiers: ['primary', 'shift'] },
          },
          regions: ['page', 'editable'],
          modals: [],
          resolve: function (context) {
            if (context && context.modal !== null) return { status: 'blocked', reason: 'close the open dialog first' };
            return { status: 'handled', run: function () {
              if (!runtime.getSnapshot().overviewOpen) { runtime.openOverview(); return; }
              try { const input = document.querySelector('.tvo-search'); if (input && typeof input.focus === 'function') input.focus(); } catch (error) {}
            } };
          },
        });
      }, 'tab-workspace: workbench overview shortcut');
    }
  } catch (error) {
    try { console.warn('[dsh-tab-workspace] overview shortcut unavailable', error); } catch (ignored) {}
  }
  try {
    applyHandoffClient(ctx, { runtime: runtime });
  } catch (error) {
    try { console.warn('[dsh-tab-workspace] handoff UI unavailable', error); } catch (ignored) {}
  }
}
