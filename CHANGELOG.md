# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Planned

- Tab context menu (close others, close to the right) and drag-to-reorder.
- Upstream design discussion for per-session tabs and multi-instance panels after collecting beta feedback.
- Compatibility runs against newer DSH releases.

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
