# Compatibility

Latest verification date: 2026-12-20.

| DSH version | Surface | Status | Notes |
|---|---|---|---|
| 0.3.0-rc.4 | DSH Desktop, macOS | **Verified (0.1.0 baseline; 0.2.2–0.3.0 automated gates; unreleased + actions automated only)** | Manual 0.1 smoke on the live Desktop app plus automated state/controller/UI coverage through 0.3.0. The 0.2 pointer checks, 0.3.0 real Web load, and the unreleased + native actions live smoke were run in DSH Web; native Desktop was not re-run for these versions. |
| 0.3.0-rc.4 | DSH Web, Chromium on macOS | **Verified (0.2.1 pointer smoke; 0.2.2 clean install + automated gate; npm 0.3.0 clean install + UI load)** | Disposable fresh Web profile installed from npm as `dsh-tab-workspace@0.2.1`: sidebar opened 插件 and 自动化任务 tabs, `+` reopened a closed tab, dragging 自动化任务 onto 插件 reordered the tabs, the active tab stayed selected, and reload restored the order and active tab; right-clicking the inactive 插件 tab showed only applicable actions and closed it. A second brand-new profile installed 0.2.2 by name, matched registry integrity, and loaded the plugin/tab picker in Chromium. A third isolated home/profile installed the published npm tarball at exact version 0.3.0; installed package was 0.3.0, `client.js` sha256 matched the repository artifact, and the server loaded the tab bar in driver-owned Chromium with the idle Chat glyph. Release provenance is SLSA v1 and npm `latest` is 0.3.0. The local-link build of the same final code had also loaded before release. **Unreleased + actions:** a separate disposable DSH Web 0.3.0-rc.4 Chromium profile (built-in Browser sidebar enabled in that profile only) linked to the working tree showed New terminal → native zsh tab, Shell menu → bash → new bash terminal, New browser → native Browser start page, and New terminal from the active Plugins tab → returned to Chat with the right-sidebar terminal visible while main tabs stayed 对话/插件. See [VERIFICATION.md](VERIFICATION.md) |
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
| `ctx.sessions.list` snapshot/subscribe: `byId[id].retainedBy.mainView`, row `running`, `projectionsBySession[id].values.subagentCatalog` | Identify the current main-view session, use row running as fallback, find catalog entries and their mode/state for recursive descendant activity |
| `ctx.uiSession.sessionStatus.getSnapshot()/subscribe()` (`SessionStatus.running`) | Running/stopped facts from Host status events and main-session list baselines; descendant status uses the same fallback as DSH’s catalog. Catalog/fallback rows do not establish Host running state, so a cold-reload child-only baseline can lag until an event arrives. Completion-only fields are ignored. |
| `ctx.locale.register` / `ctx.locale.subscribe` | Localized strip labels |
| `ctx.sidebarRightTabs.get(kind).guide` / `.subscribe(…)` | Show New terminal/New browser only when DSH's sidebar kind exposes its `new` guide |
| `ctx.sidebarRight` (`mounted`, `commandTarget`, `openTabFromTarget`, `openTabIn`, `openTabs`) | Delegate native right-sidebar opening; return to Chat first when a global panel hides the sidebar; explicit Shell path uses `openTabIn` params |
| `ctx.shortcuts.catalog.getSnapshot()/subscribe()` (`terminal.new`, `browser.new`) | Effective key hints and `aria-keyshortcuts` |
| optional `ctx.webTerminals.launchShells(sessionId, signal)` / `selectShell(path)` | Same Shell discovery/selection as DSH's terminal sidebar guide; absent service hides the caret |
| DOM markers `[data-shell-overlay]`, `[data-global-panel]`, `[data-sidebar-collapsed]` and CSS variable `--dsh-frame-leading-clearance` | Layout anchoring and window-control clearance |
| DSH CSS tokens `--dsw-alias-*` | Theme integration |

## Before widening the declared range

1. Run `npm run verify`.
2. Install the built bundle in a disposable profile running the new DSH release.
3. Run the manual checklist in [VERIFICATION.md](VERIFICATION.md) — especially macOS collapsed sidebar, right bar open, and restart persistence.
4. Update the table, `CHANGELOG.md`, and `engines.dsh` only after the candidate passes.

DSH exposes these APIs to client plugins but is still pre-1.0. Treat every DSH upgrade as a compatibility event; the layout discovery and service guards are designed to fail soft, not to guarantee forward compatibility.