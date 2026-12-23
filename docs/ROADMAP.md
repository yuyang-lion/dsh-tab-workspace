# Roadmap

This roadmap is directional, not a promise of dates. Priorities change with beta feedback.

## 0.5.x — workbench overview and handoff return (development candidate, not released)

- **2026-12-23:** implemented the Figma 09 proposal as two independent lines: a read-only cross-context workbench overview with grouping, type filters, search, running hints, live previews and explicit jumps; and handoff return with a persistent recipient source bar, editable summary with optional references, an attributed card appended to the original session, and explicit Keep / Let the original agent continue follow-up.
- **Tentative decisions kept visible:** delivery never starts the original agent by itself; the overview defaults to most-recently-used order with running only as a badge; this version allows one return per handoff link. Whether delivery should optionally auto-continue, another default sort, and multiple returns per handoff chain remain product questions. See [OVERVIEW-AND-RELAY.md](./v0.5/OVERVIEW-AND-RELAY.md).
- **Status:** 102 automated tests and repository checks pass; the real isolated DSH Web 0.3.0-rc.4 run verified the overview. Full live return E2E, final-build terminal preview replay and accessibility/perf smoke remain release gates. Nothing in this line is published; npm `latest` is still 0.3.0.

## 0.4.x — context-scoped tabs, agent handoff, upgrade resilience (included in the v0.5 candidate line, not released)


- **2026-12-21 planning draft** — the user rejected global accumulation: each left-sidebar menu or conversation is its own context. The middle top strip shows only that context's root, its own `+` children and the `+`; switching away hides but keeps them, switching back restores the whole layout (Orca-style, without splits). Start with the [v0.4 document set](./v0.4/README.md), final [Figma 06](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189) and [PRD](./v0.4/PRD.md) / [SPEC](./v0.4/SPEC.md).
- **Final prototype details**: the conversation context keeps DSH's native title row, PTC, tools and secondary navigation below; the only added control is `+` after PTC, and the duplicate 对话 secondary entry is removed. A Figma state for conversation contexts with added children still has to be drawn before UI implementation.
- **Upgrade resilience is a release gate**: DSH HostPort capability probes, fail-open when contracts are missing, no monkey-patching host methods, narrow tested `engines.dsh`, and a real upgrade/clean-install matrix. Complete zero-maintenance compatibility with arbitrary future DSH releases cannot be promised while DSH is pre-1.0. See [development plan](./v0.4/DEVELOPMENT-PLAN.md), [test plan](./v0.4/TEST-PLAN.md), [risk assessment](./v0.4/RISK-ASSESSMENT.md).
- **Status (2026-12-23):** the context-tab candidate and merged handoff flow are implemented in source and pass 74 automated tests; `dsh-agent-handoff@0.1.0` was merged into this package. Release gates (upgrade matrix, broader Desktop/a11y/perf evidence) remain open; nothing in v0.4 is published — npm `latest` is still 0.3.0.
- **Previous exploratory increment (unreleased, now needs rework)**: the Figma 05 `+` menu, Shell picker and real DSH terminal/browser bodies in the central area remain useful exploration. The existing global `tabs` model is superseded by the context plan above and must not be released as v0.4. The old increment stays in history for rollback only.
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
