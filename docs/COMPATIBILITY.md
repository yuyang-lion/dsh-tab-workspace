# Compatibility

Latest verification date: 2026-12-23 (merged v0.4 candidate; still unpublished — npm latest is v0.3.0).

> **Merged v0.4 candidate (2026-12-23, NOT released):** the former standalone `dsh-agent-handoff` was merged into `dsh-tab-workspace`; `npm run verify` passes 72/72 and the merged bundle hot-reloaded in DSH Desktop 0.3.0-rc.4 with one handoff button, a live model/effort/context dialog, and Escape closing it. A follow-up isolated DSH Web 0.3.0-rc.4 Chromium smoke then used the merged bundle for **both** Latest-state and Full-record handoffs: both created/opened a new session in the same workspace, selected `opencode-go/deepseek-v4.1-flash`, delivered the expected handoff prompt and got provider-summary titles while the source remained intact. Details in [VERIFICATION.md](VERIFICATION.md). No released npm package or new DSH version was tested.
>
> **Original context-tabs v0.4 candidate (2026-12-21; now committed, NOT released):** context-scoped tabs and the native conversation header action slot were exercised on DSH **0.3.0-rc.4**, macOS: Web/Chromium in one disposable profile (strip, native tabs, logical highlight) and DSH Desktop in the user's refreshed real non-empty conversation (native header `+` opened the portaled picker visibly beyond the header; secondary nav without 对话). Desktop picker-item selection/chips/root-return and native tabs, other OS/browser, and the next-release compatibility matrix are not verified. Existing `engines.dsh` (`^0.3.0-rc.4`) is unchanged and no GitHub CI/release occurred. See [IMPLEMENTATION-NOTES.md](v0.4/IMPLEMENTATION-NOTES.md) and [VERIFICATION.md](VERIFICATION.md). The table below remains the historical record for published code until the candidate is released.

| DSH version | Surface | Status | Notes |
|---|---|---|---|
| 0.3.0-rc.4 | DSH Desktop, macOS | **Verified (0.1.0 baseline; 0.2.2–0.3.0 automated gates; unreleased v0.4 header `+` live check only)** | Manual 0.1 smoke on the live Desktop app plus automated state/controller/UI coverage through 0.3.0. The 0.2 pointer checks, 0.3.0 real Web load, and the unreleased + native actions live smoke were run in DSH Web; native Desktop was not re-run for these versions. For the local v0.4 candidate, a real non-empty DSH Desktop conversation confirmed that the native header `+` opens the portaled picker beyond the clipped title cluster and the secondary nav has no 对话 tab; picker-item selection/chips/root-return and native tabs were not replayed on Desktop. |
| 0.3.0-rc.4 | DSH Web, Chromium on macOS | **Verified (0.2.1 pointer smoke; 0.2.2 clean install + automated gate; npm 0.3.0 clean install + UI load)** | Disposable fresh Web profile installed from npm as `dsh-tab-workspace@0.2.1`: sidebar opened 插件 and 自动化任务 tabs, `+` reopened a closed tab, dragging 自动化任务 onto 插件 reordered the tabs, the active tab stayed selected, and reload restored the order and active tab; right-clicking the inactive 插件 tab showed only applicable actions and closed it. A second brand-new profile installed 0.2.2 by name, matched registry integrity, and loaded the plugin/tab picker in Chromium. A third isolated home/profile installed the published npm tarball at exact version 0.3.0; installed package was 0.3.0, `client.js` sha256 matched the repository artifact, and the server loaded the tab bar in driver-owned Chromium with the idle Chat glyph. Release provenance is SLSA v1 and npm `latest` is 0.3.0. The local-link build of the same final code had also loaded before release. **Unreleased central native tabs:** the same disposable Web profile, local-link build and driver-owned Chromium showed `+` → New terminal adding a 终端 tab **in the central top strip** with an interactive zsh body under it (typed `echo TABW_MAIN_OK` => output), Shell submenu zsh/bash with bash creating a second central 终端 tab showing `bash-3.2$`, and `+` → New browser adding a 浏览器 tab with DSH's native toolbar in the center and loading https://example.com. Tab switching kept the terminal alive and reattached the loaded page; closing the active terminal selected the browser neighbor and the first terminal stayed interactive after closing its sibling; reload left only Chat (no ghost native tabs). The right sidebar did not open. See [VERIFICATION.md](VERIFICATION.md) |
| 0.3.0-rc.4 | DSH Web, other browsers/OS; Windows/Linux Desktop | Not tested | Engine range is not widened by this run |
| Other releases | All | Not claimed | `engines.dsh` is `^0.3.0-rc.4` |

## Required DSH client services and slots

| Contract | Use |
|---|---|
| `shell.overlay` (root list slot) | Always-mounted tab bar plus reserved overlay placement |
| `conversation.session.header.utilities` | Borderless handoff entry (Figma 08 v0.2) in the conversation header |
| `ctx.uiWorkspace`, `ctx.modelDirectories.directoryFor(sessionId)` | Handoff creates/opens the new session in the current workspace and reads the live model directory |
| `ctx.slots.entriesOfSlot('main')` / `ctx.slots.entriesOfSlot('sidebar.panellist')` | Panel availability, titles, icons, ordering |
| `ctx.slots.subscribe('main' \| 'sidebar.panellist', …)` | Refresh metadata and prune unregistered tabs |
| `ctx.layout.panelInfo.getSnapshot().activePanelId` / `.subscribe(…)` | Mirror DSH selection into tabs |
| `ctx.layout.selectPanel(id)` (or `null` for Chat) | Switch panels from tabs and picker |
| `ctx.sessions.list` snapshot/subscribe: `byId[id].retainedBy.mainView`, row `running`, `projectionsBySession[id].values.subagentCatalog` | Identify the current main-view session, use row running as fallback, find catalog entries and their mode/state for recursive descendant activity |
| `ctx.uiSession.sessionStatus.getSnapshot()/subscribe()` (`SessionStatus.running`) | Running/stopped facts from Host status events and main-session list baselines; descendant status uses the same fallback as DSH’s catalog. Catalog/fallback rows do not establish Host running state, so a cold-reload child-only baseline can lag until an event arrives. Completion-only fields are ignored. |
| `ctx.locale.register` / `ctx.locale.subscribe` | Localized strip labels |
| `ctx.sidebarRightTabs.get(kind).guide` / `.subscribe(…)` | Show New terminal/New browser only when DSH's sidebar kind exposes its `new` guide |
| `ctx.sidebarRight.mounted` / `.openTabs` | Read the current session hint and the sidebar-owned terminal tab baseline while extending `webTerminals.retainTabs` for main-area terminal tabs; no right-sidebar open method is called |
| `ctx.slots.entriesOfSlot('sidebar.right.pane.tab')` / `ctx.slots.register({name:'main',key})` | Reuse DSH\'s live terminal/browser body components and their browser inject/store; dynamically mount one main panel per central native tab. Browser uses DSH\'s live renderer store (`_scopes`/`_host().storeOf`) when available and otherwise a local live store fallback — a private pre-1.0 integration surface |
| `ctx.theme.getTheme()` / `theme/change` | Theme observable supplied to DSH\'s reused terminal body; terminal also reads DSH locale namespace `sidebarTerminal`, browser `sidebarBrowser` |
| `ctx.shortcuts.catalog.getSnapshot()/subscribe()` (`terminal.new`, `browser.new`) | Effective key hints and `aria-keyshortcuts` |
| `ctx.webTerminals.launchShells(sessionId, signal)` / `selectShell(path)` / `view` / `close` / `retainTabs` | Same Shell discovery/selection; create the native terminal model for a central tab; close on tab ×; temporarily union main-owned terminal tabs into the retention list (restored on stop). `sidebarTerminal` and `sidebarBrowser` locale namespaces are bound for reused bodies |
| DOM markers `[data-shell-overlay]`, `[data-global-panel]`, `[data-sidebar-collapsed]` and CSS variable `--dsh-frame-leading-clearance` | Layout anchoring and window-control clearance |
| DSH CSS tokens `--dsw-alias-*` | Theme integration |

## Before widening the declared range

1. Run `npm run verify`.
2. Install the built bundle in a disposable profile running the new DSH release.
3. Run the manual checklist in [VERIFICATION.md](VERIFICATION.md) — especially macOS collapsed sidebar, right bar open, and restart persistence.
4. Update the table, `CHANGELOG.md`, and `engines.dsh` only after the candidate passes.

DSH exposes these APIs to client plugins but is still pre-1.0. Treat every DSH upgrade as a compatibility event; the layout discovery and service guards are designed to fail soft, not to guarantee forward compatibility.