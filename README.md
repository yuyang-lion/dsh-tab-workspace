<p align="right">🌐 <strong>English</strong> · <a href="./README.zh.md">简体中文</a></p>

# DSH Tab Workspace

[![CI](https://github.com/yuyang-lion/dsh-tab-workspace/actions/workflows/ci.yml/badge.svg)](https://github.com/yuyang-lion/dsh-tab-workspace/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Context-scoped tabs and agent handoff for DeepSeek Harness (DSH).**

![DSH tab strip](assets/tab-bar.png)

DSH normally swaps one global panel into the main content area at a time. Tab Workspace adds a compact tab strip above that area: click several left-sidebar menus and each becomes a tab you can return to, close, or add from a `+` picker.

> **v0.5.2 released (2026-12-27):** documentation-only maintenance release; runtime code is unchanged from v0.5.1. Published as **`dsh-tab-workspace@0.5.2`** on npm (`latest`) and GitHub Release `v0.5.2`. See the [changelog](CHANGELOG.md) for the post-release DSH 0.3/0.4 verification notes.
>
> **v0.5.1 feature release (2026-12-25):** implements Figma 09's **workbench overview** (a temporary read-only navigator across contexts: grouping, type filters, search, running hints, live snapshots and keyboard jumps) and **handoff return** (a persistent source bar on the recipient session, editable summary with optional references, an attributed summary card appended to the original session, and an explicit Keep / Let the original agent continue choice). Delivery never starts the original agent and no auto-continue option is needed; only pressing Continue sends a follow-up prompt. The v0.4 context-scoped tabs and handoff flow remain part of this candidate line. **R1 follow-up (confirmed 2026-12-23):** the workbench overview dialog is 680×525 (about 30% smaller), restored against R1 Figma 10A/10B, with a 28×28 close × in place of the top-right Esc pill. Published as **`dsh-tab-workspace@0.5.1`** on npm and GitHub Release `v0.5.1`; DSH range is `^0.3.0-rc.4 || ^0.4.0-alpha.1` and the R1 dialog follows DSH's dark theme. 0.5.1 restores legacy DSH activation through optional dual-key session-status injection. See the [v0.5 feature notes](docs/v0.5/OVERVIEW-AND-RELAY.md) for scope, evidence and open questions.

## Status

- **v0.3.0 — public preview** (December 2026): adds a running indicator to the Chat tab.
- **v0.5.2 released (2026-12-27)** — documentation-only release; runtime code is unchanged from v0.5.1. Adds the post-release DSH 0.3.0-rc.4 / 0.4.0-alpha.1 verification records. Published as npm `dsh-tab-workspace@0.5.2` (`latest`) and GitHub Release `v0.5.2`.
- **v0.5.1 released (2026-12-25)** — adds the cross-context workbench overview and handoff return (09A–09E), restores DSH 0.3.0-rc.4 + 0.4.0-alpha.1 activation via optional dual-key session-status injection, and gives the R1 overview a dark-theme palette. Includes the v0.4 context-scoped tabs and merged handoff flow with summary-title retry. **104/104** automated tests and `npm run verify` pass; isolated DSH Web 0.4.0-alpha.1 runs verified the overview, dark theme, and the full handoff-return loop (Latest state, Keep, Continue); remaining gaps are in the [v0.5 notes](docs/v0.5/OVERVIEW-AND-RELAY.md). Published as npm `dsh-tab-workspace@0.5.1` and GitHub Release `v0.5.1`.
- **v0.4.0 context-scoped tabs and handoff** (now part of the v0.5 candidate line) — each left-sidebar menu or conversation owns its own tab strip; `+` adds scoped terminal/browser/panel children, and a native conversation-header `+` action renders through a portal. The former standalone **dsh-agent-handoff** plugin is now merged into this package: its header action, model/effort picker, Latest state / Full record context modes and new-session flow are included. The original v0.4 baseline passed 74 tests.
- Verified on DSH Desktop **0.3.0-rc.4** on macOS (core 0.1 baseline). The real 0.2 pointer/persistence smoke (drag, context menu, reopen, reload) ran on npm **0.2.1** in DSH Web 0.3.0-rc.4 with Chromium on macOS; **0.2.2** passed the automated gate plus a clean-profile npm install. **0.3.0** passes the automated gate (49 tests), is published on npm as `latest` with SLSA provenance, and was installed by exact version in a fresh isolated DSH Web profile where the tab bar loaded in Chromium. Running-state toggles are covered by the built bundle in jsdom with simulated DSH activity sources; a real running/completed-turn visual smoke and a native Desktop recheck remain open. Windows, Linux and other browsers were not tested yet; see [Compatibility](docs/COMPATIBILITY.md).
- The public package is published on npm as `dsh-tab-workspace` (current `latest`: 0.5.2). You can also install from GitHub source as shown below.
- Roadmap and 1.0 scope: [docs/ROADMAP.md](docs/ROADMAP.md).

## Product design

The product design is public in Figma (view access). The file includes the base design pages (cover and overview, product screens, interaction and states, components and foundations, handoff and accessibility) plus the later proposal pages, including **05 · 提案 · + 新建终端与浏览器**, **06 · 提案 · 标签跟随左侧上下文**, and the latest handoff design **07 · 原型 · 交给其他智能体** (v0.1, 2026-12-21). Behaviour added after the original snapshot is recorded in the PRD and SPEC.

[![DSH Tab Workspace product design — cover and overview](assets/figma-design-overview.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=0-1)

[Open the Figma design file](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=0-1) · [Open the Interaction & states page](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)

[Open the revised + actions proposal](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3) · [Open the handoff prototype — 07](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=22-640)

[![DSH Tab Workspace interaction and states board](assets/figma-design-interaction-states.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)

### Workbench overview and handoff return (v0.5 / Figma 09)

The v0.5 candidate adds two independent capabilities on top of scoped `+` children and handoff:

- **Workbench overview:** invoked explicitly from the conversation header / global-panel tab strip or with `Mod+Shift+K`. It groups terminal/browser/panel children by context, filters by type, searches labels/types/context names, shows existing running/loading hints and live snapshots, and opens the selected tag with Enter. It is read-only: no merges, migrations or rewritten ownership, and other contexts keep their order and persisted state.
- **Handoff return:** the recipient session shows a persistent source bar and Return result entry. The editable dialog optionally adds Key results / Files & commits / Full transcript references; confirmation appends an attributed summary card to the original session. Choose Keep only or Let the original agent continue — delivery itself never starts the agent.

[Open Figma page 09](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=66-30) · [Implementation notes and open questions](docs/v0.5/OVERVIEW-AND-RELAY.md)

Still pending product confirmation: the default action after delivery (this version waits for the explicit Continue click), the overview's default sort (this version: most recently used first), and multiple returns on one handoff chain (this version: one return per handoff link).

### v0.4 context-scoped tabs prototype

The latest product prototype changes tab ownership from one global strip to **one strip per left-sidebar context**. Switching a left menu or conversation replaces the visible strip; switching back restores that context's children and last active tab. The conversation header keeps DSH's native title, PTC controls and secondary navigation, with only the new `+` action added.

[![Context-scoped tabs prototype overview](docs/assets/context-scoped-tabs-overview.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)

[![Context-scoped tabs interaction states](docs/assets/context-scoped-tabs-interaction-states.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)

### Hand off to another agent

**Hand off to another agent** is now part of this v0.4 candidate (merged from the former standalone `dsh-agent-handoff` plugin). A borderless 16×16 blue exchange-arrow button at the far right of the native conversation header opens a modal. Choose an available agent/model from DSH's live model directory, adjust its reasoning effort, choose **Latest state (recommended)** or **Full record**, and click **Start session**. The plugin creates a new session in the same workspace, selects the model and effort, sends the handoff context as the first prompt, and opens the new page; the original session is not modified.

The new session title is intentionally left to DSH's automatic summary title provider (not renamed to the model name); a host route retries the summary if the first attempt falls back. See [the full handoff implementation guide](docs/AGENT-HANDOFF.md) for data sources, screenshots, tests and limits.

![Handoff dialog](docs/assets/handoff/handoff-dialog.webp)
![New session created from latest state](docs/assets/handoff/latest-state-session.webp)

**Implemented scope vs. the initial Figma concept:** the merged build follows the 07 context flow, but the final trigger uses the borderless v0.2 arrow from Figma page **08 · 提案 · 交接图标精简**. The prototype's **Fast** switch and **opening in Terminal** option are not implemented in this release; this build opens a new Chat session only. The 07 frames below remain the product concept for the flow and copy adjustments.

#### Initial Figma concept (07A–07E)

- **07A · Entry** — a blue circular double-arrow icon on the right of the native conversation header; its hover label is “交给其他智能体”.
- **07B · Default dialog** — the “交给其他智能体” modal shows the source conversation and “只读交接当前工作区与最新进展 · 原会话保持不变”. It offers target agent, context and opening mode, with Cancel / Start session.
- **07C · Agent picker** — search all agents and models, choose an agent from a provider group (for example DeepSeek V4.1 Flash 1214 or the free channel), set reasoning effort, and optionally enable Fast.
- **07D · Context** — “最新状态（推荐）” passes the latest instruction, the previous agent’s latest progress report, the current workspace state and the path to the original conversation record. “完整记录” asks the new agent to read the whole conversation before starting. Switching context does not change the original session.
- **07E · New session** — confirming with “开始会话” adds a new independent agent session to the current workspace (shown as `dsh-tab-workspace`), opens its page, and leaves the original conversation unchanged. The new page starts with “已接手” and a handoff-context card.

<p align="center">
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-647"><img src="docs/assets/handoff-07a-entry.png" width="49%" alt="07A — Blue handoff entry on the conversation header with hover tooltip"></a>
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-691"><img src="docs/assets/handoff-07b-default.png" width="49%" alt="07B — Hand off to another agent dialog, default state"></a>
  <br><sub><b>07A</b> Entry icon &nbsp;·&nbsp; <b>07B</b> Default dialog</sub>
</p>

<p align="center">
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-760"><img src="docs/assets/handoff-07c-agent-picker.png" width="49%" alt="07C — Agent picker with provider models, reasoning effort and Fast toggle"></a>
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-854"><img src="docs/assets/handoff-07d-context-options.png" width="49%" alt="07D — Context picker comparing latest-status and full-record modes"></a>
  <br><sub><b>07C</b> Agent picker &nbsp;·&nbsp; <b>07D</b> Context options</sub>
</p>

<p align="center">
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-945"><img src="docs/assets/handoff-07e-new-session.png" width="78%" alt="07E — Confirmed handoff opens a new independent agent session with a handoff context card"></a>
  <br><sub><b>07E</b> Confirmed: new agent, new page, original conversation unchanged</sub>
</p>

All five concept images above are exported from the Figma frames (07A–07E) and stored under `docs/assets/`. The product rationale, proposed requirements and acceptance rules are in the [v0.4 PRD](docs/v0.4/PRD.md) and [v0.4 SPEC](docs/v0.4/SPEC.md); the implementation deltas are recorded in the PRD §13.5 and SPEC §11.6.

For the v0.4 context-scoped design and handoff implementation, read the [v0.4 PRD](docs/v0.4/PRD.md) and [v0.4 SPEC](docs/v0.4/SPEC.md). The earlier published 0.3.0 baseline remains in the [current PRD](docs/PRD.md) and [current SPEC](docs/SPEC.md).

## Features

- **Open from the sidebar** — clicking a global left-sidebar menu opens it as a tab if needed and activates it. Re-clicking an open menu just activates its existing tab.
- **Switch, close, stay oriented** — click any tab to switch. `×` closes it. Closing the active tab moves to its right neighbour, then its left, then the pinned Chat tab.
- **Pinned Chat tab** — the first tab is always Chat and follows the currently selected session.
- **Running indicator** — while the current conversation or a subagent in its reachable session tree is running, Chat’s icon becomes a rotating accent ring, even when Chat is in the background. It disappears when work completes or stops; unread/failed reminders alone and other background sessions do not trigger it. The ring respects reduced motion and exposes its status through `aria-busy` and localized text. Other global panels expose no DSH activity state and receive no inferred spinner.
- **+ new-tab picker** — opens a menu of the available left-sidebar panels with their original icons and an “Open” marker for already open panels. Choose one to add or focus it.
- **Native New terminal / New browser from + (unreleased)** — when DSH's sidebar provides those guide entries, `+` shows a **New content** group after Reopen and before the global panels. Shortcut hints use the current DSH bindings. The terminal caret opens DSH's discovered Shell list. Choosing either action adds an icon-bearing **终端 / Terminal** or **浏览器 / Browser** tab to this top strip and makes it active; DSH's own terminal or browser body fills the central content area below the strip, with real terminal input and the native browser toolbar/page. Each click creates another independent central tab (no “Open” state). These tabs are live-only: they are not written to tab-workspace storage, do not appear in Reopen history and are not restored after reload; closing them releases their DSH resources. Launching from a global-panel tab appends the native tab without replacing existing tabs or switching to Chat. Browser availability follows DSH (the built-in Browser sidebar is off by default in the web profile).
- **Drag to reorder** — drag a panel tab onto another tab; an insertion line shows whether it will land before or after it. The pinned Chat tab stays first and the new order is persisted.
- **Tab actions** — right-click a tab for Close, Close other tabs, Close tabs to the right, and Reopen closed tab when available. Only actions that apply to that tab are shown.
- **Reopen closed tab** — after closing, use Reopen closed tab from a tab context menu or the `+` picker. The current runtime remembers up to 25 closed panel ids.
- **Local persistence** — open tabs and the last active tab are stored locally and restored after a DSH restart when those panels are still registered.
- **Keyboard support** — on a focused tab: ArrowLeft / ArrowRight, Home, End; Delete / Backspace closes a closable tab. The `+` menu and tab context menus support Up/Down/Home/End and Escape.
- **Fits the frame** — follows the DSH theme, re-aligns on window resize and sidebar/right-bar changes, handles macOS window controls, and respects reduced motion.
- **Hand off to another agent (v0.4 candidate)** — a borderless blue arrow button in the conversation header opens a model/effort/context dialog. Start session creates a new session in the same workspace, sends a generated “Latest state” or “Full record” handoff prompt and opens it; the source session stays unchanged. The new session’s title is left to DSH’s context-summary provider.
- **No external network requests, no telemetry.**

## Install

### From the DSH UI

1. Open **Plugins → Add plugin**.
2. Enter `dsh-tab-workspace` and install it, then choose **Enable now**.

Alternatively, when installing from source:

```sh
dsh plugin --profile <profile> add github:yuyang-lion/dsh-tab-workspace
```

Use the profile that DSH actually launched (for DSH Desktop it is usually `desktop`). Restart DSH or recompose the profile if the host does not hot-reload the new bundle.

### From a local checkout

```sh
npm ci
npm run build
# Then add this directory as a local bundle in a DSH profile, e.g. through the
# plugin manager's local install action or `dsh plugin --profile <profile> add <dir>`.
```

After installation, the tab strip appears above the main content area. No extra sidebar entry is added.

## Usage

- Click **GitHub**, **WeKnora**, **Plugins**, or any other global left-sidebar menu: its tab appears in the strip.
- Use the strip to switch between panels. Middle-click a closable tab (or press Delete while its tab button is focused) to close it.
- Use **+** to choose another panel from the picker. Pickers show an “Open” marker for panels that already have a tab; choosing one simply switches to it.
- Use **+ → New terminal** (the small caret chooses a Shell) or **+ → New browser** to add a native **终端 / Terminal** or **浏览器 / Browser** tab directly to this top strip. Its real interface appears in the central content area: type into the terminal, or enter a URL in the browser toolbar. You can switch away and back, reorder or close it like another tab; closing releases its DSH resources. Native tabs are live-only and do not enter reload persistence or Reopen history. The Browser item appears only when DSH enables that sidebar; from a global-panel tab the new tab is appended without switching back to Chat.
- Open tabs and the last active tab survive a DSH restart. Tabs whose panel is no longer registered are removed after startup.
- To hand a conversation to another agent, click the blue exchange-arrow button at the right edge of the conversation header, choose a target model and reasoning effort, choose **Latest state (recommended)** or **Full record**, then click **Start session**. The new session opens in the same workspace; the original stays unchanged.

## How it works

- One client plugin has two UI families: context-scoped tabs (`src/controller.js`, `src/state.js`, `src/view.js`; `shell.overlay` + `conversation.session.header.actions`) and handoff (`src/handoff/`; `conversation.session.header.utilities`), composed in [src/index.js](src/index.js) with a shared `inject` list.
- It calls DSH's own `ctx.layout.selectPanel()`, sidebar panel metadata, `ctx.modelDirectories.directoryFor(sessionId)` and session APIs through guarded calls; it never replaces DSH's layout or other plugins' main panels. The tab strip reserves its 36 px height at the top of the main content column.
- Context layout is stored locally under `dsh.tabworkspace.contexts.v1`; the legacy v0.3 key `dsh.tabworkspace.v1` is not read or rewritten. Tab titles and icons come from `sidebar.panellist` registrations.
- Handoff reads the live model directory, DSH's session Markdown export and the source event window only after the user starts a handoff. `src/handoff/handoff.js` creates the new session, selects the model/effort, sends the generated first prompt and opens the page. The host companion [index.js](index.js) adds an owner-authenticated `/api/dsh-tab-workspace/handoff-title-refresh` route that retries DSH's own context-summary title when the first attempt leaves a fallback.
- Build: [scripts/build.mjs](scripts/build.mjs) bundles src/index.js (JSX + CSS) with esbuild into the DSH module-table artifact [client.js](client.js); React and react-dom stay external. More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/v0.4/IMPLEMENTATION-NOTES.md](docs/v0.4/IMPLEMENTATION-NOTES.md) and [docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md).

## Compatibility

| Surface | Status |
|---|---|
| DSH 0.4.0-alpha.1, macOS (supported) | Updated 2026-12-25 (0.5.1): `engines.dsh: ^0.3.0-rc.4 || ^0.4.0-alpha.1`; 104/104 automated tests pass. In an isolated 0.4.0-alpha.1 Web profile, terminal execution, context-switch retention, workbench overview and an optionally enabled Browser tab loading example.com passed; Desktop shows the active plugin entries and sidebar/workbench/handoff controls. A real isolated-Web handoff-return E2E (Latest state, Keep, Continue) passed on 2026-12-25; Full-record live mode, Desktop account webviews and Desktop-native tabs were not re-run; details in [docs/VERIFICATION.md](docs/VERIFICATION.md). |
| DSH Desktop 0.3.0-rc.4, macOS (historical) | Verified 0.1 core baseline: sidebar menu → tab, switch, close, + picker, restart persistence; 0.2.2 and 0.3.0 automated gates pass (native Desktop not re-run for these versions) |
| DSH Web 0.3.0-rc.4, Chromium on macOS | Verified on npm 0.2.1: sidebar → tab, drag reorder + reload persistence, right-click close, + reopen; 0.2.2 clean-profile install and UI load pass; npm 0.3.0 installed by exact version in a fresh isolated profile (installed client hash matched the repository artifact) and its tab bar loaded in Chromium. Running-state changes were exercised in jsdom, not yet visually in a live running turn. The unreleased working tree passed a separate live smoke on DSH Web 0.3.0-rc.4 Chromium: + → New terminal added a 终端 tab to the central strip and rendered a working zsh terminal there; typing `echo TABW_MAIN_OK` printed its output. The Shell submenu listed zsh and bash; choosing bash added another central 终端 tab showing a bash prompt, and the first terminal remained interactive after closing its sibling. + → New browser added a 浏览器 tab with the native toolbar in the central content area; entering https://example.com loaded the page. Switching tabs preserved the live terminal and the loaded browser page, closing the active terminal selected the neighbouring browser tab, and a reload removed the live-only native tabs without leaving ghost entries. The right sidebar did not open |
| Windows/Linux Desktop; other DSH Web browsers and OSes | Not tested yet |
| Other DSH versions | Not claimed; the current manifest declares `engines.dsh: ^0.3.0-rc.4 || ^0.4.0-alpha.1`. 0.3.0-rc.4 support is unit-verified through the legacy optional service path; its last live run was on the 0.3-era candidate. |

The plugin injects the status service optionally and supports both DSH's current `uiSession:sessionStatus` key and the legacy `uiSession.sessionStatus` key (also reading `ctx.uiSession.sessionStatus`), so both 0.3.0-rc.4 and 0.4.0-alpha.1 can activate it. Other DSH client extension points include `shell.overlay`, `ctx.slots`, `ctx.layout.panelInfo`, `ctx.layout.selectPanel`, `ctx.sessions.list`, `ctx.uiSession.sessionStatus`, `ctx.sidebarRight`, `ctx.sidebarRightTabs`, `ctx.shortcuts`, `ctx.uiWorkspace` and `ctx.modelDirectories`; terminal Shell discovery also reads optional `ctx.webTerminals`. Handoff additionally uses DSH’s session Markdown export (`api/session.markdown`) and host services (webServer, sessionTitle, sessions). A future DSH change could require an update. Run the checklist in [docs/VERIFICATION.md](docs/VERIFICATION.md) against new DSH candidates.

On 2026-12-23, the merged bundle hot-reloaded in the current DSH Desktop 0.3.0-rc.4 session: the single header handoff button was present, its dialog opened with the live model/reasoning and context fields, and Escape closed it. A follow-up isolated DSH Web 0.3.0-rc.4 Chromium smoke exercised **both Latest-state and Full-record handoffs** with the merged bundle: each button click created and opened a new session in the same workspace, selected `opencode-go/deepseek-v4.1-flash`, delivered the expected handoff prompt, and obtained a provider-summary title after fallback while the source session stayed unchanged. Full evidence is in [docs/VERIFICATION.md](docs/VERIFICATION.md) and [docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md).

## Data and privacy

- No external network requests, analytics, or telemetry; handoff/transcript calls use DSH’s same-origin routes.
- Tab features add no access to message content. Only after the user confirms a handoff does the handoff flow read the source transcript and send a generated prompt to DSH’s model/session service; credentials are not copied.
- Local state: context layouts live under `dsh.tabworkspace.contexts.v1` in the DSH Web origin’s `localStorage` (root/child ids, order and active selection). The legacy `dsh.tabworkspace.v1` key is not read or rewritten. Clear the new key to reset the v0.4 layouts.
- The running ring reads DSH’s in-memory session `running` facts and the current session’s subagent catalog. Activity is not persisted, and no message content is read for it.
- Native terminal/browser tabs delegate their bodies to DSH's own terminal/browser renderers and services. The plugin registers a live main panel per occurrence; no network request or tab-workspace storage key is added for them.
- Icons are rendered from already-installed DSH plugins; each icon is guarded by an error boundary.
- Report security issues privately — see [SECURITY.md](SECURITY.md).

## Known limitations

- **Handoff (v0.4 candidate)** opens a new Chat session only: the Figma concept’s Fast switch and Terminal opening mode are not implemented. The target list is DSH’s live model directory; the session-record path comes from DSH’s Markdown export route. If that route is unavailable the dialog reports the error and leaves the original session unchanged.
- **One tab per global panel.** DSH's keyed `main` slot is single-instance; two tabs for the same panel are not supported. The bullets below otherwise describe the published v0.3 baseline; see the v0.4 docs for the candidate layout model.
- **Chat is one pinned tab** following the current session. This is not a per-session tab manager. The running indicator covers only the current conversation and reachable subagents in its catalog tree; it does not infer activity inside arbitrary third-party global panels. DSH’s status table reliably baselines the main session; after a cold reload a child-only run can stay unmarked until DSH sends its status event, since catalog fallback rows do not establish Host running state.
- DSH's native main-panel mount is still used for switching. Whether a panel keeps its internal state while hidden depends on that panel; some built-in pages may remount. Plugins that use their own persistent guest layer keep working as before.
- No tab groups, extra tab pinning beyond the pinned Chat tab, or cross-window dragging. Reopen history is in memory for the current runtime and is capped at 25 entries.
- Multiple DSH windows using the same profile read the same persisted tab list; changes are not live-synchronised between windows (last write wins).
- The `+` picker lists sidebar-registered global panels, plus the DSH-native New terminal / New browser actions when those sidebar guides exist. These create real tabs in the central strip backed by live DSH main panels. They are intentionally ephemeral: they are not persisted or reopened after reload, and each new click creates another tab. DSH Web disables the built-in Browser sidebar by default. Terminal and browser body components are obtained from DSH's live sidebar tab registry, so this unreleased integration is verified only against DSH 0.3.0-rc.4 (and not native Desktop yet).

## Development

Requires Node.js 20 or newer.

```sh
npm ci
npm run build     # bundle src/ → client.js (committed artifact)
npm test          # node:test state/controller/layout/bundle/handoff + React/jsdom UI tests
npm run check     # package/repository readiness checks
npm run verify    # build + test + check
```

Edit files in [src/](src/); [client.js](client.js) is generated by the build — do not hand-edit it. The v0.5 candidate currently passes **102 automated tests** (including v0.4 context-tab and handoff coverage plus v0.5 overview, ledger, return-route and built-bundle UI tests), including `npm run verify` build and repository checks. Detailed notes: [docs/v0.5/OVERVIEW-AND-RELAY.md](docs/v0.5/OVERVIEW-AND-RELAY.md) and [docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md).

## Contributing, security and license

- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md) · [PRD](docs/PRD.md) · [SPEC](docs/SPEC.md) · [Product design](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)
- [Architecture](docs/ARCHITECTURE.md) · [Verification checklist](docs/VERIFICATION.md) · [Publishing runbook](docs/PUBLISHING.md)
- MIT © yuyang-lion
