# Roadmap

This roadmap is directional, not a promise of dates. Priorities change with beta feedback.

## 0.1.0 — public preview (current)

- Hardened prototype: modular source, generated client bundle, tests and CI.
- Core tabs, pinned Chat, `+` picker, keyboard, persistence/restore, layout resilience.

## 0.2.0 — tab management

Goal: close the most common browser-tab expectations without changing the mount model.

- Context menu on a tab: Close, Close others, Close to the right, Keep pinned group.
- Drag to reorder tabs; keep order persisted.
- Reopen last closed tab.
- Optional tab overflow menu / search when there are many tabs.
- Optional small preferences block if DSH settings exposure is stable (e.g. density, show conversation tab label).

## 1.0.0 — stable public release

Exit criteria:

- At least 1–2 weeks of public preview with no known P0/P1 defects.
- Five or more clean-install smoke runs (including at least two external users) across supported DSH versions.
- CI green; README, screenshots/demo, limitations, privacy and troubleshooting complete.
- Version coverage documented in `docs/COMPATIBILITY.md`; `engines.dsh` matches what was tested.
- Published on npm and verified from a clean DSH profile.

## 1.x and beyond — research items

These need a product decision and possibly DSH upstream work; they are not in 0.1.0:

- **Per-session tabs**: multiple conversations as tabs. Needs a different main-panel mount model than DSH's single conversation main slot.
- **Multiple instances per panel**: currently blocked by the keyed `main` slot being single per key.
- **True keep-alive tabs**: arbitrary panels staying mounted while hidden. Today retention is owned by each panel/plugin.
- Broader DSH surface verification: DSH Web, Windows/Linux Desktop, latest stable DSH.
- Optional accessibility refinements from real screen-reader testing.
