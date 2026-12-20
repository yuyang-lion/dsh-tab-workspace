# Verification

This checklist is the release gate for a DSH version. Replace the result table at the end of each run.

## Automated

```sh
npm ci
npm run verify
```

`verify` builds `client.js`, then runs `node --test` and `scripts/check.mjs` (metadata, files, forbidden local paths). The 59 tests cover state helpers, controller integration with a fake DSH context, layout discovery, built-bundle registration, and 17 React/jsdom view tests that exercise real DOM events, localStorage, the running indicator, native + actions and Shell discovery. Controller tests now cover running→stopped→running, completion-only flags, current-session switching, reachable subagent descendants, external/migration/cycle guards, summary fallback, native guide/shortcut availability, target semantics and per-session fallback. CI repeats `verify` on Node 20/22/24 and checks that `client.js` matches a fresh build.

## Manual smoke in DSH Desktop or DSH Web

Prerequisites: a disposable or backed-up DSH profile; the published or built bundle installed/enabled; DSH 0.3.0-rc.4.

- [ ] Tab strip appears above the main content area with a pinned Chat tab and a `+` button; content below it is not overlapped.
- [ ] Click a global left-sidebar menu (for example 插件): a new tab appears at the end and becomes active; the panel content is visible below the strip.
- [ ] Click another left menu: second tab appended and active; the first panel's state remains according to its own behaviour.
- [ ] Click the first tab: it becomes active and the panel switches. `aria-selected` follows the visual state.
- [ ] Drag a panel tab onto the left or right half of another tab: an insertion line appears, dropping moves it, Chat stays first, the active tab is unchanged, and a full reload retains the new order and active panel.
- [ ] Right-click a panel tab: only applicable actions appear (Close, Close other tabs, Close tabs to the right, Reopen closed tab when available). Chat has no Close action.
- [ ] Close other tabs from a panel: Chat plus that tab remain and it becomes active. Close to the right: only the suffix closes; if its active tab was closed the selection moves to the context tab.
- [ ] After closing, Reopen closed tab appears in both the tab context menu and the `+` picker; it restores and activates the most recently closed panel; repeated reopens walk back through the in-memory history (max 25); the action disappears when nothing is restorable.
- [ ] Tab context menus close on outside click, Escape and window blur; Up/Down/Home/End move focus. Escape returns focus to the invoking tab; a state-changing menu action focuses the new active tab. Opening the menu from the keyboard places it beside the tab rather than at the viewport corner.
- [ ] Click `+`: picker lists available panels in sidebar order with their icons; already-open entries show the Open/已打开 marker. Choose a new panel: a tab is appended and selected. Escape returns focus to `+`.
- [ ] Close an active middle tab: the right neighbour becomes active. Close the last tab: the left neighbour becomes active. Close the only panel tab: Chat becomes active.
- [ ] Closing the active tab with Delete/Backspace, middle click, or the × button moves keyboard focus to the new active tab. Closing an inactive tab leaves the active tab/content unchanged.
- [ ] Pinned Chat tab has no close button; middle click / Delete do nothing to it.
- [ ] With the current conversation running (a response or agent work is in progress), Chat’s leading icon becomes a rotating accent ring; the ring still shows when another tab is active. `aria-busy=true`, localized running text/tooltip are present. Reduced-motion mode shows the static ring.
- [ ] When that turn completes or is stopped, the ring disappears and the normal Chat glyph/title return. Unread-only/error reminders alone never make it spin; switching to an idle session hides it. A running subagent in the current conversation’s reachable catalog tree keeps it visible even if its parent is idle; external aliases and migration-blocked branches do not.
- [ ] A running session other than the current main-view session, and activity inside an unrelated third-party global panel, do not spin Chat.
- [ ] Open `+` with terminal/browser guides available: after Reopen (when present) a `右侧栏新建` group lists New terminal and New browser before global panels. Their shortcut hints match the effective DSH bindings; the terminal caret opens the same shell names/selected shell as DSH's sidebar; choosing a shell uses it for a new terminal.
- [ ] New terminal, Shell-selected terminal, and New browser each create native right-sidebar tabs without adding a main tab, an Open state, close history or tab-workspace storage. Repeating an action creates another tab. If no guide exists (for example Browser on the default web profile) its row is absent; while shells load/fail the status, Retry and Esc ordering behave. From a global-panel tab, the action returns to Chat first so the right sidebar is visible and existing main tabs remain.
- [ ] Press ←/→, Home, End while a tab is focused: focus and selection move through the tablist.
- [ ] With enough panel registrations to reach 40 tabs (only reproducible with a host/fixture providing 40+ panels), selecting a 41st evicts the oldest closable panel, keeps Chat first, leaves the new tab active, and reloads with the same 40-tab state.
- [ ] Resize the window narrower (including around 768px): the strip tracks the main column width and does not overlap the right bar.
- [ ] Toggle the left sidebar and open/close the right bar: strip moves/resizes correctly; macOS collapsed sidebar leaves room for traffic lights/controls.
- [ ] Switch light/dark theme: readable surface, border, selected tab and hover states.
- [ ] Restart DSH or reload the tab (or the app fully): previously open tabs return; the last active tab is restored if it is still a registered panel.
- [ ] Disable/uninstall the plugin: strip disappears and the main content regains the reserved space; no horizontal scroll or orphan attribute remains.
- [ ] No uncaught errors in the renderer console while exercising the above.

## Result — 2026-12-20, unreleased + native actions, DSH 0.3.0-rc.4, macOS

| Item | Result | Evidence |
|---|---|---|
| Automated gate for unreleased + native actions | Pass — 59 tests | `npm run verify`: 14 state + 22 controller + 4 layout + 2 bundle registration + 17 React/jsdom view tests; build and repository checks pass. The same 59 tests passed on local Node 20.20.2, 22.22.1 and 24.23.0. `npm pack --dry-run` includes 11 files: 29,088-byte tarball / 85,276-byte unpacked, generated `client.js` 46,693 bytes. |
| Native + actions under the built React bundle | Pass — working tree | jsdom+React 18 with the real built client and DSH-shaped services: right-sidebar group appears only for available guides, after Reopen and before panels; effective keys/aria mirror shortcuts; guide or shortcut changes rerender; primary terminal/browser rows call native DSH navigation; an explicit Shell uses selectShell + shellPath; missing guide hides its row; all main tabs/storage stay unchanged except the documented return to Chat. |
| Shell submenu under the built React bundle | Pass | loading → ready shows zsh (selected) and bash; ↑/↓ focus, choosing bash calls native selectShell/openTabIn with shellPath and pane/guide placement; failed state has Retry; closing via Esc aborts an in-flight discovery and first returns focus to the Shell trigger (the second Esc closes the picker). |
| Live + native actions in DSH Web | Pass — isolated local build | Fresh DSH_HOME `/tmp/tabw-native-actions`, web template profile `native-check`, local working-tree link, built-in Browser sidebar enabled in that disposable profile, DSH Web 0.3.0-rc.4 Chromium owned by the driver. The real + menu showed the right-sidebar group; New terminal opened a zsh terminal in the right sidebar; the Shell menu showed zsh ✓ / bash, and choosing bash created another terminal showing a bash prompt; New browser opened DSH's native browser start page with its HTTP(S) address field. The three baseline main tabs were not replaced by terminal/browser tabs. After the final return-to-Chat change, choosing New terminal from the active Plugins tab returned to Chat with the new terminal visible in the right sidebar; main tabs remained 对话 and 插件. |
| Native Desktop / real running turn | Not run for this increment | The live pass was in DSH Web with an isolated profile; no model turn or native Desktop retest was performed for the new + actions. |

## Result — 2026-12-20, DSH 0.3.0-rc.4, macOS

| Item | Result | Evidence |
|---|---|---|
| Automated gate for 0.3.0 | Pass — 49 tests | `npm run verify`: 14 state + 19 controller + 4 layout + 2 bundle registration + 10 React/jsdom view tests; build and repository checks pass. The same 49 tests passed on local Node 20.20.2, 22.22.1 and 24.23.0; GitHub CI run [50569567905](https://github.com/yuyang-lion/dsh-tab-workspace/actions/runs/50569567905) passed on Node 20/22/24. |
| Running indicator under the built React bundle | Pass — 0.3.0 | jsdom+React 18 with real built client and simulated DSH observables: running true adds Chat `.dsh-tabw-spinner`/`data-running`/`aria-busy=true` and localized status, survives switching to an `插件` tab, and removes icon/ARIA/title on running false. Separate controller cases cover direct and deeper running descendants with idle ancestors, recursive cycles, external entries, unknown status + summary fallback, explicit false overriding stale summary, and background unrelated sessions. CSS contains keyframe/infinite rotation and reduced-motion animation none. |
| Fresh 0.3.0 isolated DSH Web load | Pass | A new DSH home/profile (`spin-check`) initialized from the web template, linked to the local `/Volumes/ORICO/dsh/tab-workspace` build, started on an ephemeral 127.0.0.1 port. In a driver-owned Chromium window the tab strip showed pinned 对话 and `+`; the updated Client activated with all six injected services. Idle state showed the normal Chat glyph, no runtime error. |
| Published npm 0.3.0 + clean-profile install | Pass | Release run [50569567936](https://github.com/yuyang-lion/dsh-tab-workspace/actions/runs/50569567936) passed OIDC publish and signed the provenance; npm `latest` and registry version are 0.3.0 with SLSA provenance v1, integrity `sha512-KKb7cuZQCXZ5xx9xLDRLcOW0SBQrHaA0o9dbDHDYV3lh3RI2qEoAjlJR2Yq8puMlLhLZN5aaSULJqFkpQfc4iQ==`, 24,083-byte tarball / 64,039-byte unpacked. In a brand-new isolated DSH home (`release-spin`) initialized from the web template, explicit `dsh plugin … add dsh-tab-workspace@0.3.0` installed it; installed package version 0.3.0 and client.js sha256 `24863a0683356be817ebf901e0e48e01367fa7c6552210121d5ce8a1c9133770` matched the repository artifact. |
| Fresh npm-installed 0.3.0 real Web UI load | Pass | The `release-spin` server opened on an ephemeral 127.0.0.1 port in driver-owned Chromium. The built-in tab list (`内容区标签页`), Chat tab, and `+` control were present in the accessibility snapshot; idle Chat showed its normal glyph and no spinner. The live running→completed visual still needs a credentialed turn. |
| Community Plugin Market submission | Pending review | [awesome-dsh-plugin PR #24823](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24823) adds only `data/plugins/yuyang-lion__dsh-tab-workspace.yml` for v0.3.0 (npm latest). The repository was about 15 hours old at submission; the catalogue's 1-day age gate clears at `2026-12-20T12:04:39Z` and its scheduled re-check reruns the verdict. Automated check was still running when recorded; the plugin is submitted but not yet listed. |
| Running indicator in a live running/completed turn | Not yet run | The toggle is verified against the built React bundle with DSH-shaped status/service snapshots. No current model credential was available in the disposable profile, so a real turn was not sent; native Desktop and a real live turn remain manual follow-up. |
| Automated gate for 0.2.2 | Pass — 43 tests | Historical: 14 state + 15 controller + 4 layout + 2 bundle registration + 8 React/jsdom view tests; build and repository checks pass. |
| React/jsdom view suite | Pass | Real built bundle + React 18 in jsdom: layout reservation/cleanup, `+` picker and focus, arrow/Home/End and Delete handoff, × close handoff, context-menu actions/Escape focus, keyboard menu anchoring, drag reorder persistence, reload restore. Suite also passed on local Node 20.20.2, 22.22.1 and 24.23.0; CI passed Node 20/22/24. |
| Published npm package + clean-profile install | Pass — 0.2.2 | In a brand-new isolated DSH home/profile initialized from the web template, `dsh plugin --profile release-check add dsh-tab-workspace@0.2.2` installed the registry tarball; pnpm lock integrity matched the npm `dist.integrity`, and the installed `client.js` header reported v0.2.2. |
| Published npm package + real Web UI | Pass — 0.2.1 | In a brand-new isolated DSH home/profile initialized from the web template and installed with `dsh plugin --profile tabw-live add dsh-tab-workspace@0.2.1`, a driver-owned Chromium window opened the served UI. |
| Fresh 0.2.2 real Web UI load | Pass | The isolated server for the clean 0.2.2 profile opened in driver-owned Chromium: the tab strip appeared, `+` showed 插件 / 自动化任务, and choosing 插件 appended and activated its tab with the plugin panel rendered. |
| Sidebar → tab in real Web UI | Pass | Clicking 插件 appended its tab and rendered the plugin panel; clicking 自动化任务 appended and activated its tab. |
| Drag reorder + persistence in real Web UI | Pass | Dragged 自动化任务 onto 插件 in Chromium. Order became 对话 / 自动化任务 / 插件 with 自动化任务 still active; after a full reload the same order and active panel returned. |
| Right-click menu + close in real Web UI | Pass | Right-clicking inactive 插件 showed only 关闭标签页 and 关闭其他标签页; choosing close removed 插件 and kept 自动化任务 active. |
| Reopen via `+` in real Web UI | Pass | After the close, the picker displayed 重新打开关闭的标签页; clicking it restored 插件 at the end and made it active. |
| DSH Desktop macOS | Partial | Earlier live Desktop smoke verified the 0.1 core baseline. The 0.2 pointer pass above was done in DSH Web; keyboard/focus changes are covered by automated React DOM tests, not a native Desktop keyboard pass. |
| Windows/Linux Desktop, other browsers, DSH versions other than 0.3.0-rc.4 | Not run | — |

### Previous result — 2026-12-19, DSH Desktop 0.3.0-rc.4, macOS

- Live Desktop smoke: sidebar menu → tab, tab switching, `+` picker → new tab, active/inactive close and neighbour fallback, refactored bundle in live DSH; restart restored open tabs (active-panel restore covered by controller tests).
- 0.2.0 pointer actions were not confirmed in the shared Desktop window at that time; the 2026-12-20 DSH Web pass above closes that evidence gap for drag, right-click, and reopen in a real browser host.

## Known gaps in the automated gate

- `tests/view.test.mjs` runs the built bundle and real React DOM events in jsdom; it is not a Playwright/Electron E2E run against the native Desktop shell. Real Desktop pointer/keyboard/screen-reader smoke is still manual.
- Running-state transitions use simulated DSH `sessions.list` / `sessionStatus` snapshots in tests and the isolated UI load was idle. A live running/completed/stopped turn and screen-reader announcement still need a manual pass.
- Cross-platform runs (DSH Web outside Chromium/macOS, Windows/Linux Desktop) and independent external-user clean installs remain release-evidence gaps for 1.0.
- The 59-test suite has no coverage for 40+ real panels in a host UI; capacity behavior is covered with state/controller fixtures. The `+` post-selection focus gap remains open (the new native actions hand focus to DSH's own navigation rules). Running-indicator tests use hand-written DSH-shaped observables; the live cold-reload subagent baseline and live running-turn visual remain manual. Native action tests use DSH-shaped stand-ins; the isolated DSH Web Chromium pass covers terminal, Shell selection and Browser, but not native Desktop or every Web theme/width.
