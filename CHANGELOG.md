# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.2] — 2026-12-27

Documentation-only maintenance release; runtime code is unchanged from 0.5.1. Released to npm as `dsh-tab-workspace@0.5.2` (`latest`) via GitHub Actions Trusted Publishing, with GitHub Release `v0.5.2`.

### Documentation

- **Post-release DSH compatibility verification (2026-12-25, no product code changes):** after the previously missing `@anthropic-ai/sdk@0.129.0` returned to the registry, v0.5.1 was exercised again on real DSH Web **0.3.0-rc.4** and **0.4.0-alpha.1** in fresh disposable profiles, using an isolated local OpenAI-compatible mock model provider instead of user credentials. DSH 0.3 passed plugin load, terminal/panel tabs, R1 overview, a live running indicator, Latest-state handoff, editable return delivery, reload/Keep/reload/Continue with one new source turn, and disabled 「已回传」 persistence. DSH 0.4 passed Full-record handoff with both source turns, return delivery/persistence with no auto-run, and a live running indicator. `npm test` remains 104/104. Scope limits, measurements and links are in [docs/VERIFICATION.md](docs/VERIFICATION.md) and [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

## [0.5.1] — 2026-12-25

Released to npm as `dsh-tab-workspace@0.5.1` (`latest`) via GitHub Actions Trusted Publishing, with GitHub Release `v0.5.1`. Follow-up to 0.5.0 for dual DSH compatibility and dark-theme overview support.

### Fixed

- **DSH 0.3.0-rc.4 + 0.4.0-alpha.1 dual compatibility:** removed the version-specific `uiSession:sessionStatus` key from the required `inject` list. Both `uiSession:sessionStatus` and legacy `uiSession.sessionStatus` are now optional child injections; the runtime resolves the nested property and both guarded service keys, binds the provider when it arrives and refreshes running state. `engines.dsh` again accepts `^0.3.0-rc.4 || ^0.4.0-alpha.1`. Unit coverage simulates both service names and late provider arrival; 104/104 tests pass. The 0.4.0-alpha.1 live smoke confirmed the plugin loads without the required status key and that the local update exposes the status refresh path. A full 0.3.0-rc.4 live run was attempted but its dependency tree could not be installed in this environment (`@anthropic-ai/sdk@0.129.0` unavailable from the registry); the legacy path remains unit-verified, not live-verified on 0.3.
- **R1 overview dark theme:** the 680×525 dialog now uses named color tokens for its light palette and overrides them under DSH's `body[data-ds-dark-theme]`; the empty/selected/preview/primary button states are warm-dark with measured key text contrasts of 8:1–15:1. The light 10A/10B look is unchanged. Verified in the isolated DSH 0.4.0-alpha.1 Web page and screenshot `docs/assets/v05/overview-dark-live.png`.

## [0.5.0] — 2026-12-25

Released to npm as `dsh-tab-workspace@0.5.0` (now `latest`) via GitHub Actions Trusted Publishing, with GitHub Release `v0.5.0`. The v0.4 context-tabs and merged-handoff work described below is included in this release.

### Fixed

- **DSH 0.4.0-alpha.1 compatibility (2026-12-24):** migrated the Client service key from `uiSession.sessionStatus` to `uiSession:sessionStatus` in the `inject` declaration and the controller's guarded service lookup (property access remains `ctx.uiSession.sessionStatus`), rebuilt `client.js`, and narrowed `engines.dsh` to `^0.4.0-alpha.1`. `npm run verify` passes **102/102** on Node 22.22.1. In an isolated DSH 0.4.0-alpha.1 Web profile, the tab strip appeared on a global panel, `+` → New terminal mounted a working terminal that executed `echo TABW_E2E_OK`, switching to another left context and back restored the live terminal, the workbench overview opened with a live preview, and an explicitly enabled Browser kind created a tab that loaded `https://example.com`. The real Desktop host loaded the plugin as active and showed the workbench, handoff and sidebar entries. Real-account Desktop embedded pages and the handoff dialog, return UI and an actual Latest/Full handoff turn were not re-run on 0.4.0-alpha.1 in this pass; their contracts and automated coverage are recorded in [docs/VERIFICATION.md](docs/VERIFICATION.md).
- **Handoff-return E2E on isolated DSH Web 0.4.0-alpha.1 (2026-12-25):** created a real source conversation, ran the handoff dialog (Latest state, DeepSeek-V4.1-Flash), edited the prefilled return draft, switched attachments, confirmed delivery, reloaded to confirm the attributed card persisted, chose Keep, reloaded to confirm kept state, then chose Continue and observed the original agent add exactly one follow-up turn. See [docs/VERIFICATION.md](docs/VERIFICATION.md) and screenshots `docs/assets/v05/handoff-sourcebar-live.png` / `handoff-return-live.png`. Full-record 0.4 live mode, two-tab concurrent duplicate confirmation, Desktop account webviews and Desktop-native tabs remain automation-covered or untested.

### Added

- **Workbench overview (Figma 09A–09B):** an explicitly invoked, temporary read-only navigator. It lists every context's terminal, browser and panel children grouped by context, keeps the active context marked, filters by type, searches full tag labels/types/context names, shows existing running/loading state, and previews the selected tab's live terminal/browser/panel snapshot. Arrow keys / Home / End / Enter / Esc drive the dialog; jumping restores the chosen tag inside its own context without reordering, merging or rewriting any other context. Opened by a keyboard shortcut (`Mod+Shift+K`) or the new overview trigger in the conversation header and global-panel tab strip. Terminal preview caches snapshot frames and incrementally accumulated output frames from existing terminal state; it adds no background task. See `docs/v0.5/OVERVIEW-AND-RELAY.md`.
- **Handoff return (Figma 09C–09E):** a recipient session now shows a persistent source bar (source title, Latest state / Full record mode, brief popover and Return result entry). Return opens an editable-summary dialog with optional Key results / Files & commits / Full transcript references; confirmation appends one source-attributed summary to the original session and switches to it. The original session renders a native transcript card with the summary, attachment footer, and an explicit 「仅保留 / 让原智能体继续」 choice. Delivery alone never prompts or starts the original agent; clicking Continue sends one normal user follow-up prompt to that session. 「仅保留」 only records the choice and keeps the summary. The recipient prompt remains unchanged in history.
- **Host return bridge and ledger:** `handoff-ledger.js` persists handoff links and return/action state under `$DSH_HOME/state/dsh-tab-workspace/handoffs.json` (owner-only, atomic). `index.js` adds owner-authenticated, plugin-header-gated routes for ledger read, link record, return delivery and return action, alongside the existing title refresh route. A return is stored as an ordinary append-only `user/message` event (source kind `tab-workspace/handoff-return`, form `relay`, metadata in `source.handoffReturn`); the client registers an exclusive conversation node definition to render its card. The original session keeps its history and model; no chat mass-copy occurs.
- **UX review polish:** Tab-trapped/focus-restoring return modal with inert background; ledger-status-gated card actions with retry; kept→continue path; already-returned drafts kept in the dialog with explanation; live shortcut-chord hints; source bar anchored to its own header plus ledger failure retry; no-tabs empty copy and filtered count corrections.
- **Automated coverage:** new pure-logic tests (`tests/v05-logic.test.mjs`), persistent-ledger tests (`tests/handoff-ledger.test.mjs`), host-route tests (`tests/handoff-return-host.test.mjs`) and built-bundle jsdom/React tests for overview, return dialog, return card and explicit Continue/Keep. The candidate now passes **102 automated tests** (run `npm test` for the live count in this working tree).

### R1 overview follow-up — confirmed 2026-12-23

- **Dialog footprint:** the overview dialog is now **680×525** (about 30% smaller than the first implementation's 972×752), centered with the R1 warm palette, typography, spacing, icon tile + type pill preview, terminal snapshot colours and footer keycaps restored from Figma 10A/10B. The dialog opens with focus on the dialog itself, not the search input, so the default state matches 09A without an inner input outline or focus ring.
- **Close affordance:** the top-right Esc pill is replaced by a **28×28 close ×** button (`aria-label` Close overview). The Esc keyboard shortcut and its footer hint remain.
- **Search state:** clicking the field or pressing ⌘K/CtrlK inside the dialog focuses it with the 09B blue ring; the lead, `Search results` column heading, result summary, blue `Open in its context` button, `Close and keep this page` footer copy and the `Why only N shown?` explainer card now follow 10B/09B. The field hint displays the real in-dialog focus shortcut (`⌘ K` / `Ctrl K`), not the global open shortcut.
- **Preview metadata:** default previews show the workspace basename and last activity from the existing session summary; search previews use 09B's switch/restore copy. The selected group keeps its blue edge only while searching.
- **Verification:** 102/102 tests pass; a fresh isolated DSH Web 0.3.0-rc.4 Chromium run measured the real `.tvo-panel` at 680×525 and exercised default, search and panel-preview states (screenshots in `docs/assets/v05/overview-*-live.png`).

### Product decisions

- **Return default (confirmed 2026-12-23):** delivery only appends the attributed summary card. It never auto-continues the original agent, and no auto-continue feature or setting is needed. The original agent continues only when the user explicitly clicks 「让原智能体继续」.
- **Overview ordering (still open):** most recently used context first; running is only a badge, never a sort priority. Search results keep context grouping and recency order.
- **Multiple returns on one handoff chain (still open):** not enabled in v0.5. Each handoff link accepts one return; an idempotent replay returns the original record and never appends a second message. A future chain/adoption policy is not yet defined.

### Added (v0.4 line, previously unreleased)

- **Context-scoped tabs (local candidate, unreleased):** each left-sidebar menu panel and each conversation now owns its own layout. Switching left navigation replaces the entire visible tab strip with that context's root plus its own added children; switching back restores its saved children and last active tab. Global cumulative tabs and the single pinned Chat model are removed. State uses the independent schema-1 key `dsh.tabworkspace.contexts.v1`; legacy `dsh.tabworkspace.v1` is never read, rewritten or auto-imported.
- **Context-aware `+`:** adds native New terminal / New browser children and current global-panel children to the current context only. Panel children are deduplicated within one context; the same-named left menu opens its own separate context. Native children stay alive across context switches and are released on tab close/plugin stop; they are live-only (never persisted or re-opened). Capacity is bounded to 12 children per context, 64 persisted contexts and 6 live native tabs; reaching a cap refuses new additions without evicting existing tabs.
- **Native DSH conversation header integration:** registers in the official `conversation.session.header.actions` slot to add the `+` after DSH's session actions and show existing context children as chips. DSH's title, PTC/tools and secondary navigation remain owned by DSH; the duplicate native Chat view tab is hidden with a plugin-prefixed CSS rule because the context header already represents Chat. Global-panel contexts use the central plugin tab strip.
- **Terminal/browser lifecycle:** the native terminal and browser bodies/controllers are reused through DSH's registered entries. Terminal retention now uses a subscribed union of sidebar and plugin terminal tabs instead of replacing `webTerminals.retainTabs`. A scoped `shell.overlay` and the header action slot share one runtime with defensive subscriptions, error boundaries, per-context closed stacks, external-host reconciliation and cleanup on dispose.
- **Tests and live smoke (local only):** 54 automated tests (13 state, 20 controller, 15 real-bundle React/jsdom view, 2 bundle, 4 layout) pass on Node 20.20.2, 22.22.1 and 24.23.0. The `+` picker is rendered through a `react-dom` portal on `document.body` with fixed positioning anchored to the trigger, because the native title cluster clips overflow; regression tests cover the portal, anchor positioning/clamping, resize/scroll repositioning, outside-pointer close and Esc focus return. A local isolated DSH Web 0.3.0-rc.4 Chromium run verified the rebuilt portaled picker is visible from the Plugins strip plus, scoped terminal/browser creation, live terminal and loaded example.com retained across left-menu switches, browser close returning to the live terminal, logical Plugins highlight when an Automation panel child is shown, and clean reload with no ghost native tabs/legacy writes. A real DSH Desktop 0.3.0-rc.4 nonblank conversation check (refreshed local build) confirmed the native header `+` opens the portaled picker visibly beyond the 76px header and the secondary nav has no 对话 tab. Still open: real-session picker-item→chips→root-return/close/switch replay, Desktop native tabs, upgrade matrix and accessibility live checks. See `docs/v0.4/IMPLEMENTATION-NOTES.md`. Source, docs and product prototype snapshots were committed on 2026-12-22; the npm package was not bumped or published. This 54-test baseline predates the handoff merge; the merged candidate now passes 74 tests.

- **Hand off to another agent — merged implementation (unreleased):** incorporated the former standalone `dsh-agent-handoff@0.1.0` code into `src/handoff/` and merged its host companion into `index.js`. The conversation header gets a borderless blue 16×16 exchange-arrow button (Figma 08 v0.2) that opens a model/effort/context dialog; it reads DSH’s live model directory, supports Latest state (recommended) and Full record, creates a new session in the current workspace, selects the chosen model/effort, sends the generated handoff prompt and opens it without modifying the source session. New-session titles are left to DSH’s context-summary provider, with an owner-authenticated `POST /api/dsh-tab-workspace/handoff-title-refresh` host retry. The **Fast** switch and **Terminal** opening mode from the early Figma concept remain unimplemented; the shipped entry/icon and dialog follow the actual implementation. Migrated 18 handoff tests (logic, icon, host), added 2 merged-bundle UI integration tests, and updated bundle assertions: `npm run verify` is now **74/74**. The standalone bundle was removed from the desktop profile; original Figma 07A–07E concept frames and real implementation screenshots remain in `docs/assets/`. Post-merge isolated DSH Web 0.3.0-rc.4 Chromium smoke ran both Latest-state and Full-record handoffs successfully: new sessions opened in the same workspace, selected `opencode-go/deepseek-v4.1-flash`, received the expected prompts, and got provider-summary titles; the source stayed intact. Full notes: `docs/AGENT-HANDOFF.md`, PRD §13.5 and SPEC §11.6.

### Planned

- Upstream design discussion for per-session tabs and multi-instance panels after collecting beta feedback.
- Compatibility runs against newer DSH releases.
- Optional tab overflow menu/search and further accessibility testing.

## [0.3.0] - 2026-12-20

### Added

- The pinned Chat tab now shows a rotating accent ring in its icon slot while the current conversation is running, including when Chat is in the background. A running subagent reachable through that conversation’s catalog tree (excluding external aliases and migration-blocked branches, with cycle protection) also keeps the indicator visible; completion, stopping, unread-only reminders and unknown status do not spin.
- Running status is exposed to assistive technology with `aria-busy`, localized running text and a tooltip. The ring uses DSH theme tokens and becomes a static status glyph under `prefers-reduced-motion`.
- The client runtime subscribes to DSH `sessions.list` and `uiSession.sessionStatus`; the controller exposes `isTabRunning(id)` and emits when only activity changes. Controller and jsdom/React tests now cover the lifecycle (49 tests total).

## [0.2.2] - 2026-12-20

### Added

- A jsdom + React 18 view-test suite that loads the built client bundle and exercises real DOM events, focus, drag reorder, and localStorage restore (43 tests total).

### Fixed

- The runtime now enforces the same `MAX_TABS = 40` bound as stored state. At the limit, the oldest closable panel is evicted into closed-tab history so the newly selected panel is persisted as active instead of disappearing after reload.
- Reopening a closed panel through the sidebar or `+` picker removes its stale history entry; close records are deduplicated so repeated close/manual-reopen cycles cannot crowd out real closed tabs from the 25-slot stack.
- Closing the active tab with Delete/Backspace, middle click, the close button, or a context-menu action hands focus to the new active tab. Escape in a tab context menu returns focus to its invoking tab.
- Keyboard-invoked tab context menus open beside the tab instead of falling back to the viewport's top-left corner.

## [0.2.1] - 2026-12-20

### Added

- First npm publication of `dsh-tab-workspace`; the package is now installable by name.
- GitHub Actions releases publish to npm through OIDC Trusted Publishing with provenance; no long-lived npm token is stored in the repository.

### Changed

- The release workflow verifies that the pushed tag matches `package.json`, uses Node 24 with npm 11.21.3, and runs on `actions/checkout@v7` and `actions/setup-node@v7`.

## [0.2.0] - 2026-12-19

### Added

- Drag-to-reorder for panel tabs with before/after insertion indicators; the pinned Chat tab stays first and the new order is persisted.
- Tab context menu with only applicable actions: Close, Close other tabs, Close tabs to the right, and Reopen closed tab.
- Reopen closed tab from the tab context menu and the `+` picker; the current runtime keeps up to 25 closed panel ids.
- Context menu keyboard navigation (Up/Down/Home/End), Escape/outside-click dismissal, and focus on open.
- Unit and controller tests for reorder, bulk close, selection fallback, closed-tab history and reopen (31 tests total).

## [0.1.0] - 2026-12-19

### Added

- Browser-style tab strip above the DSH main content area, anchored and resized with DSH's frame.
- Click a global left-sidebar panel to open or focus its tab; switch tabs, close tabs, and fall back to the nearest neighbour or Chat.
- Pinned Chat tab following the current session.
- `+` picker listing sidebar-registered global panels with their original icons and open state.
- Keyboard navigation and middleware-safe tab-close keys; focus management and accessible tab/menu roles.
- Persisted tab list and active tab (`localStorage` key `dsh.tabworkspace.v1`), restore after restart, and startup pruning of unregistered panels.
- Defensive layout discovery and retries when the DSH frame or content column is not ready yet.
- Unit and bundle smoke tests, esbuild source pipeline, repository readiness checks, CI and release workflows.
- English and Simplified Chinese documentation, MIT license, security/contribution guides, and 180 px marketplace icon.

### Changed

- Renamed the local prototype package `@local/dsh-tab-workspace` to the public package name `dsh-tab-workspace`.
- Split the single prototype file into pure state, controller, layout, view, locale and stylesheet modules under `src/`; `client.js` is now a generated artifact.
- Hardened malformed persisted state handling, icon failures (error boundary), unavailable DSH services, and cleanup on plugin unload.

### Fixed

- Closing the last panel tab now returns to Chat without leaking a stale active id.
- Label thunks that throw no longer break rendering of the strip or picker.
- The `+` button now sits directly after the last tab.
