# Verification

This checklist is the release gate for a DSH version. Replace the result table at the end of each run.

## Automated

```sh
npm ci
npm run verify
```

`verify` runs `scripts/build.mjs`, `node --test` (state helpers, controller with fake DSH context, built-bundle smoke), and `scripts/check.mjs` (metadata, files, forbidden local paths). CI repeats it on Node 20/22/24 and checks that `client.js` matches a fresh build.

## Manual smoke in DSH Desktop

Prerequisites: a disposable or backed-up DSH profile; this bundle installed/enabled; DSH 0.3.0-rc.4.

- [ ] Tab strip appears above the main content area with a pinned Chat tab and a `+` button; content below it is not overlapped.
- [ ] Click a global left-sidebar menu (for example GitHub): a new tab appears at the end and becomes active; the panel content is visible below the strip.
- [ ] Click another left menu: second tab appended and active; the first panel's state remains according to its own behaviour.
- [ ] Click the first tab: it becomes active and the panel switches. `aria-selected` follows the visual state.
- [ ] Drag a panel tab onto the left or right half of another tab: an insertion line appears, dropping moves it, Chat stays first, the active tab is unchanged, and a full reload retains the new order.
- [ ] Right-click a panel tab: only applicable actions appear (Close, Close other tabs, Close tabs to the right, Reopen closed tab when available). Chat has no Close action.
- [ ] Close other tabs from a panel: Chat plus that tab remain and it becomes active. Close to the right: only the suffix closes; if its active tab was closed the selection moves to the context tab.
- [ ] After closing, Reopen closed tab appears in both the tab context menu and the `+` picker; it restores and activates the most recently closed panel; repeated reopens walk back through the in-memory history (max 25); the action disappears when nothing is restorable.
- [ ] Tab context menus close on outside click, Escape and window blur; Up/Down/Home/End move focus; opening the `+` picker dismisses an open tab menu and vice versa.
- [ ] Click `+`: picker lists available panels in sidebar order with their icons; already-open entries show the Open/已打开 marker. Choose a new panel: a tab is appended and selected.
- [ ] Close an active middle tab: the right neighbour becomes active. Close the last tab: the left neighbour becomes active. Close the only panel tab: Chat becomes active.
- [ ] Close an inactive tab: active tab/content do not change.
- [ ] Pinned Chat tab has no close button; middle click / Delete do nothing to it.
- [ ] Press ←/→, Home, End while a tab is focused: focus and selection move through the tablist. Delete/Backspace closes a closable focused tab. Escape closes the picker and returns focus to `+`.
- [ ] Resize the window narrower (including around 768px): the strip tracks the main column width and does not overlap the right bar.
- [ ] Toggle the left sidebar and open/close the right bar (including fullscreen): strip moves/resizes correctly; macOS collapsed sidebar leaves room for traffic lights/controls.
- [ ] Switch light/dark theme: readable surface, border, selected tab and hover states.
- [ ] Restart DSH (or reload the app fully): previously open tabs return; the last active tab is restored if it is still a registered panel; the docked panel/content appears.
- [ ] Disable/uninstall the plugin: strip disappears and the main content regains the 36px; no horizontal scroll or orphan attribute remains.
- [ ] No uncaught errors in the renderer console while exercising the above.

## Result — 2026-12-19, DSH Desktop 0.3.0-rc.4, macOS

| Item | Result | Evidence |
|---|---|---|
| Automated tests | Pass — 31 tests | `node --test` (13 state + 12 controller + 4 layout + 2 built-bundle tests) |
| Sidebar menu → tab | Pass | GitHub menu selected; GitHub tab appended and active, panel loading below the strip |
| Tab switching | Pass | Clicked 插件/Chat tabs; active state, aria-selected, and main panel followed |
| `+` picker → new tab | Pass | Opened picker, chose Google; Google tab appended and selected |
| Close active/inactive, neighbour selection | Pass | Closed Google → GitHub active; closed GitHub → Figma active; returned to Chat |
| Restart persistence | Pass (tabs) | After a DSH app restart the open tabs were restored from local storage; active-tab restore was covered by controller tests |
| Refactored 0.1.0 build in live DSH | Pass | After the package rename and renderer reload, the active `dsh-tab-workspace` bundle loaded cleanly: tab switch 插件市场 → Chat followed the active state, and the `+` picker opened with panel rows and closed again. No client sync error banner remained. |
| Windows/Linux/Web | Not run | — |

### 0.2.0 note

- `npm run verify` passed after the 0.2.0 version bump: 31 tests, build and repository checks.
- The pointer-driven 0.2 actions (drag, right-click menu, reopen click) have thorough pure/controller coverage but were not manually confirmed in the shared live DSH window during this run because another session was actively using it and synthetic right-click events did not open the menu. Run the new checklist items in a quiet window before declaring 0.2.0 fully live-verified.

## Known gaps in the automated gate

- No browser-level DOM/E2E test is committed yet; the live-app smoke above is manual because a disposable DSH host is required.
- The active-tab restore path is covered by controller tests with a fake DSH context and was exercised after the app restart at the prototype stage; the fresh-release manual pass should confirm it again.
