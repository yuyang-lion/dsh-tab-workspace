# Roadmap

This roadmap is directional, not a promise of dates. Priorities change with beta feedback.

## 0.4.x — + native actions (unreleased, current working tree)

- The [Figma proposal 05](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3) (revised after user review) adds a New content group in `+`: New terminal (with DSH Shell list) and New browser create real tabs in the **central strip**, backed by dynamic DSH main panels and DSH's own terminal/browser body renderers. Shortcut hints use effective DSH bindings only. Native tabs are live-only, independent, switch/reorder/close like other tabs and never return to Chat or open in the right sidebar.
- Follow-up: release this increment (version, changelog promotion, npm provenance), then complete real Desktop and live model-turn verification.
- Follow-up from 0.3.0 review: fix keyboard focus after choosing a `+` picker panel row or Reopen, and consider a Figma state for the running ring.

## 0.3.x — activity visibility (released)

- 0.3.0 adds an animated running indicator to the pinned Chat tab while the current conversation or a reachable subagent in its session tree is running. It derives only from DSH session status, hides on completion/stop, keeps working when Chat is in the background, exposes `aria-busy`/localized status, and respects reduced motion.

## 0.2.x — tab management

- Hardened prototype: modular source, generated client bundle, tests and CI.
- Core tabs, pinned Chat, `+` picker, keyboard, persistence/restore, layout resilience.
- Drag to reorder tabs (pinned Chat stays first) with persisted order.
- Tab context menu: Close, Close others, Close to the right, Reopen closed tab.
- Reopen closed tab from the context menu and `+` picker (in-memory, up to 25 entries).
- Patch 0.2.1 publishes the package on npm through GitHub Actions Trusted Publishing with provenance.
- Patch 0.2.2 hardens the runtime tab bound, closed-tab history, and keyboard focus handoff, backed by real React/jsdom UI tests.

## 0.1.0 — public preview

- First public release with core tabs, pinned Chat, `+` picker, keyboard, persistence/restore, and responsive layout anchoring.

## 1.0.0 — stable public release

Exit criteria:

- At least 1–2 weeks of public preview with no known P0/P1 defects.
- Five or more clean-install smoke runs (including at least two external users) across supported DSH versions.
- CI green; README, screenshots/demo, limitations, privacy and troubleshooting complete.
- Version coverage documented in `docs/COMPATIBILITY.md`; `engines.dsh` matches what was tested.
- Published on npm and verified from a clean DSH profile.

## 1.x and beyond — research items

These need a product decision and possibly DSH upstream work; they are not in the 0.3.x line:

- **Per-session tabs**: multiple conversations as tabs. Needs a different main-panel mount model than DSH's single conversation main slot.
- **Multiple instances per panel**: currently blocked by the keyed `main` slot being single per key.
- **True keep-alive tabs**: arbitrary panels staying mounted while hidden. Today retention is owned by each panel/plugin.
- Broader DSH surface verification: DSH Web, Windows/Linux Desktop, latest stable DSH.
- Optional accessibility refinements from real screen-reader testing.
- If DSH later exposes generic activity for third-party global panels, extend the Chat-only indicator to those authoritative signals; do not infer from text or DOM polling.
