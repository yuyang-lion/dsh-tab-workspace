# Compatibility

Latest verification date: 2026-12-20.

| DSH version | Surface | Status | Notes |
|---|---|---|---|
| 0.3.0-rc.4 | DSH Desktop, macOS | **Verified (0.1.0 baseline; 0.2.2 automated gate)** | Manual 0.1 smoke on the live Desktop app plus automated state/controller/UI coverage for 0.2.2. The 0.2 pointer checks below were run in DSH Web, not repeated in the native Desktop window. |
| 0.3.0-rc.4 | DSH Web, Chromium on macOS | **Verified (0.2.1 pointer smoke; 0.2.2 clean install + automated gate)** | Disposable fresh Web profile installed from npm as `dsh-tab-workspace@0.2.1`: sidebar opened 插件 and 自动化任务 tabs, `+` reopened a closed tab, dragging 自动化任务 onto 插件 reordered the tabs, the active tab stayed selected, and reload restored the order and active tab; right-clicking the inactive 插件 tab showed only applicable actions and closed it. A second brand-new profile installed 0.2.2 by name, matched registry integrity, and loaded the plugin/tab picker in Chromium. See [VERIFICATION.md](VERIFICATION.md) |
| 0.3.0-rc.4 | DSH Web, other browsers/OS; Windows/Linux Desktop | Not tested | Engine range is not widened by this run |
| Other releases | All | Not claimed | `engines.dsh` is `^0.3.0-rc.4` |

## Required DSH client services and slots

| Contract | Use |
|---|---|
| `shell.overlay` (root list slot) | Always-mounted tab bar plus reserved overlay placement |
| `ctx.slots.entriesOfSlot('main')` / `ctx.slots.entriesOfSlot('sidebar.panellist')` | Panel availability, titles, icons, ordering |
| `ctx.slots.subscribe('main' \| 'sidebar.panellist', …)` | Refresh metadata and prune unregistered tabs |
| `ctx.layout.panelInfo.getSnapshot().activePanelId` / `.subscribe(…)` | Mirror DSH selection into tabs |
| `ctx.layout.selectPanel(id)` (or `null` for Chat) | Switch panels from tabs and picker |
| `ctx.locale.register` / `ctx.locale.subscribe` | Localized strip labels |
| DOM markers `[data-shell-overlay]`, `[data-global-panel]`, `[data-sidebar-collapsed]` and CSS variable `--dsh-frame-leading-clearance` | Layout anchoring and window-control clearance |
| DSH CSS tokens `--dsw-alias-*` | Theme integration |

## Before widening the declared range

1. Run `npm run verify`.
2. Install the built bundle in a disposable profile running the new DSH release.
3. Run the manual checklist in [VERIFICATION.md](VERIFICATION.md) — especially macOS collapsed sidebar, right bar open, and restart persistence.
4. Update the table, `CHANGELOG.md`, and `engines.dsh` only after the candidate passes.

DSH exposes these APIs to client plugins but is still pre-1.0. Treat every DSH upgrade as a compatibility event; the layout discovery and service guards are designed to fail soft, not to guarantee forward compatibility.