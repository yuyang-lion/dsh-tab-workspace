# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The + picker now contains a DSH-native **New terminal** / **New browser** group after Reopen and before global panels. Actions appear only when the corresponding sidebar kind exposes its `new` guide entry; shortcut hints come from DSH's effective shortcut catalog instead of hard-coded bindings.
- New terminal keeps DSH's Shell split menu: the caret discovers the same shells with `webTerminals.launchShells`, marks the remembered shell, exposes loading/error/retry states, and an explicit choice uses `selectShell` plus the chosen `shellPath`. Closing the submenu or picker aborts an in-flight request.
- Both actions now create real tabs in **this top strip over the central content area**, not right-sidebar tabs. Each new tab is backed by a dynamically registered DSH `main` slot whose wrapper mounts DSH's own registered terminal/browser body component. The real terminal (interactive xterm) or native browser toolbar/page renders in the center below the strip. Existing global-panel tabs remain; launching from a global-panel tab appends and selects the new central tab without returning to Chat.
- Native terminal/browser tabs are independent and live-only: no tab-workspace "Open" state, no persistence/reopen entry and no ghost restore on reload. Switching tabs preserves the live terminal and browser page; closing releases the terminal/browser occurrence and its dynamic main-panel registration. Browser availability still follows DSH (the built-in Browser sidebar is off by default in the web profile).
- Tests now cover guide/shortcut reactivity, central main-panel registration and cleanup, effective shortcuts, live-only persistence boundaries, Shell discovery/selection/error/retry/abort and key boundaries (60 tests total). A disposable DSH Web 0.3.0-rc.4 Chromium run verified central zsh/bash terminal tabs (including typed input and sibling-close retention), a browser tab opening https://example.com, tab switching/closing, reload cleanup and that the right sidebar stayed closed.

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