# Verification

This checklist is the release gate for a DSH version. Replace the result table at the end of each run.

## Automated

```sh
npm ci
npm run verify
```

`verify` builds `client.js`, then runs `node --test` and `scripts/check.mjs` (metadata, files, forbidden local paths). The 43 tests cover state helpers, controller integration with a fake DSH context, layout discovery, built-bundle registration, and eight React/jsdom view tests that exercise real DOM events and localStorage. CI repeats `verify` on Node 20/22/24 and checks that `client.js` matches a fresh build.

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
- [ ] Press ←/→, Home, End while a tab is focused: focus and selection move through the tablist.
- [ ] With enough panel registrations to reach 40 tabs (only reproducible with a host/fixture providing 40+ panels), selecting a 41st evicts the oldest closable panel, keeps Chat first, leaves the new tab active, and reloads with the same 40-tab state.
- [ ] Resize the window narrower (including around 768px): the strip tracks the main column width and does not overlap the right bar.
- [ ] Toggle the left sidebar and open/close the right bar: strip moves/resizes correctly; macOS collapsed sidebar leaves room for traffic lights/controls.
- [ ] Switch light/dark theme: readable surface, border, selected tab and hover states.
- [ ] Restart DSH or reload the tab (or the app fully): previously open tabs return; the last active tab is restored if it is still a registered panel.
- [ ] Disable/uninstall the plugin: strip disappears and the main content regains the reserved space; no horizontal scroll or orphan attribute remains.
- [ ] No uncaught errors in the renderer console while exercising the above.

## Result — 2026-12-20, DSH 0.3.0-rc.4, macOS

| Item | Result | Evidence |
|---|---|---|
| Automated gate for 0.2.2 | Pass — 43 tests | `npm run verify`: 14 state + 15 controller + 4 layout + 2 bundle registration + 8 React/jsdom view tests; build and repository checks pass. |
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
- Cross-platform runs (DSH Web outside Chromium/macOS, Windows/Linux Desktop) and independent external-user clean installs remain release-evidence gaps for 1.0.
- The 43-test suite has no coverage for 40+ real panels in a host UI; capacity behavior is covered with state/controller fixtures.
