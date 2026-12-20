# Architecture

DSH Tab Workspace is a **client-only DSH Web UI plugin**. It contributes one entry to the `shell.overlay` list slot and observes DSH's existing main-panel selection; it never replaces the layout, registers a main panel, or adds model-facing tools.

## Source map

| File | Responsibility |
|---|---|
| `src/index.js` | DSH plugin entry: declares `inject = ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'uiSession.sessionStatus', 'sidebarRight', 'sidebarRightTabs', 'shortcuts']`, registers locale dictionaries, starts the runtime, contributes the overlay slot entry. |
| `src/controller.js` | Runtime state: mirrors `layout.panelInfo` into `{ tabs, active }`, persists changes, wires/unwires subscriptions, restores the active tab, prunes unregistered panels, builds the panel catalog, derives current-session/subagent activity for `isTabRunning(id)`, exposes effective DSH native terminal/browser actions and delegates opens/shell discovery. |
| `src/state.js` | Pure, DOM-free helpers: normalization, storage parsing/serialization, open/close/prune/restore transitions, safe label resolution. |
| `src/view.js` | React tab strip, pinned Chat tab (normal Chat glyph or animated running ring), `+` picker with the native terminal/browser group and Shell submenu, keyboard handling, focus/escape handling, error boundaries, geometry effect. |
| `src/layout.js` | Defensive discovery of DSH's main content column inside the root grid. |
| `src/i18n.js` | Locale namespace `tabWorkspace` with `zh` and `en` strings. |
| `src/styles.css` | Component styles using DSH alias tokens only. Imported as text by the build. |
| `scripts/build.mjs` | esbuild bundle → `client.js` in DSH `window.__ModuleLoader__.load({ id, factory })` form. |
| `scripts/check.mjs` | Repository/release readiness assertions. |
| `tests/` | `node:test` tests for state helpers, controller integration (including session/subagent activity and native action routing), layout, the built bundle shape, and the built React UI under jsdom. |

`client.js` at the repository root is generated and committed because DSH and npm installs consume that artifact directly. Edit `src/` instead.

## Runtime flow

```text
DSH sidebar click
  └─ ctx.layout.selectPanel(id or null)
       └─ layout.panelInfo changes
            └─ controller.syncActive()
                 ├─ openPanel(tabs, id) if id is new
                 ├─ active = id (null → 'conversation')
                 ├─ localStorage['dsh.tabworkspace.v1'] = { tabs, active }
                 └─ emit immutable snapshot → React re-renders the strip

Tab click
  └─ runtime.chooseTab(id)
       └─ ctx.layout.selectPanel(id === 'conversation' ? null : id)
            └─ DSH's own main keyed slot renders the selected panel

× close
  └─ runtime.closeTab(id)
       └─ closePanel(tabs, active, id)
            ├─ inactive: remove only
            └─ active: pick right neighbour → left neighbour → conversation; selectPanel(next)
```

On `start()` the controller subscribes to:

- `ctx.layout.panelInfo` → `syncActive()`
- `ctx.slots.subscribe('main', …)` → re-evaluate available panels and retry pending restore
- `ctx.slots.subscribe('sidebar.panellist', …)` → refresh tab/picker metadata
- `ctx.locale.subscribe(…)` → refresh translated labels
- `ctx.sessions.list.subscribe(…)` → current main-view session or subagent-catalog changes re-evaluate activity
- `ctx.uiSession.sessionStatus.subscribe(…)` → session `running` changes re-evaluate activity
- `ctx.sidebarRightTabs.subscribe(…)` → terminal/browser guide availability refreshes `nativeActions`
- `ctx.shortcuts.catalog.subscribe(…)` → effective labels/aria for `terminal.new` / `browser.new` refresh `nativeActions`

`ctx.effect(() => runtime.start())` owns the cleanup: all subscriptions, the grace timer, and the restore candidate are cleared on plugin unload or HMR.

## Running indicator (0.3.0)

DSH owns execution facts; Tab Workspace does not infer them from conversation text, timers, or DOM activity. The client injects the session catalog (`sessions`) and status table (`uiSession.sessionStatus`) alongside its existing layout dependencies.

1. `sessions.list.getSnapshot()` exposes session rows. The current main-view session is the row whose `retainedBy.mainView > 0`, the same identity rule DSH's session-status UI uses. The pinned Chat tab follows this session.
2. `uiSession.sessionStatus.getSnapshot()` is a `Map<sessionId, SessionStatus>`. `running: true` comes from Host session-list baselines and `api-session/status` events. Explicit `false` hides; unknown (`undefined`) falls back to the session-list row's `running`, then stays hidden.
3. For the current session, the runtime walks `projectionsBySession[parentId].values.subagentCatalog` recursively in pre-order, mirroring DSH’s native subagent activity traversal. A visited set includes the root and blocks cycles; `mode: 'external'` aliases and `migration-required` branches are not traversed. A running non-external descendant (status running, falling back to its summary’s `running`) keeps the indicator visible while the parent and intermediate agents are idle. Other sessions’ activity is ignored.
4. `completionUnread`, `completionFailed`, `pendingInteraction`, completed turns and stopped history are not running signals. They never start the ring by themselves.
5. When the derived boolean changes, the runtime increments its revision and emits the existing snapshot subscription; React reads `runtime.isTabRunning('conversation')`. The private boolean is not added to persisted state, and tabs/active/closed history are untouched.

DSH’s status table seeds `running` only for `list.ids`; its catalog/retained-fallback child rows do not establish Host running state. Child summaries can synthesize `running:false` for an unretained scope after a cold reload, so a grandchild-only run may be hidden until a Host running event arrives. Tab Workspace deliberately uses DSH’s own `status.running ?? summary.running` precedence instead of guessing; see the SPEC cold-load boundary.
6. The view replaces only Chat's leading glyph with a 15 px ring while running. The wrapper gets `data-running=true`; the tab button gets `aria-busy=true`, a localized tooltip suffix and an `sr` status span. The ring rotates with a CSS keyframe and is static under `prefers-reduced-motion: reduce`.

Status is read live from the Client services only. No new network request, telemetry, storage key or Host call is introduced. DSH's public `PanelInfo` only exposes the selected global panel; arbitrary third-party panels do not expose an execution state, so they are not given an inferred spinner.

## Native right-sidebar actions (unreleased)

The approved + menu proposal delegates terminal/browser creation to DSH instead of copying either host feature. The runtime snapshots up to two native actions: a kind is listed only when `ctx.sidebarRightTabs.get(kind).guide` contains its `id: 'new'` entry and the `sidebarRight` service exposes native navigation. Shortcut hints come from the effective `shortcuts.catalog` entry (`terminal.new`, `browser.new`) as `keys` and `aria`; a missing key list simply omits the hint. The snapshot includes `nativeActions` and re-renders on guide or shortcut changes without touching persisted tab state.

`openNativeAction(kind, options)` resolves the current session via `sidebarRight.mounted` → `uiSession.adapter.current.key` → the main-view session. When DSH currently shows a global-panel tab it has no mounted right sidebar, so the runtime first calls `chooseTab('conversation')` (existing layout select path); that reveals the native right sidebar for the same session without adding or removing a main tab. With a captured target and no Shell override it calls `sidebarRight.openTabFromTarget(kind, target)`, mirroring DSH's own shortcut target (including guide replacement and focus handoff). For an explicit Shell choice it calls `webTerminals.selectShell(path)` and uses `sidebarRight.openTabIn(sessionId, 'terminal', { params: { shellPath }, paneId?, replaceTab? })`. If DSH does not publish a target after returning to Chat, the same `openTabIn(sessionId, kind, placement)` path is the guarded fallback. It never calls `selectPanel(kind)` for a terminal or browser and returns false on unavailable/error paths.

The terminal row's separate caret opens an in-picker Shell submenu fed by `webTerminals.launchShells(sessionId, AbortSignal)`: loading → ready/empty/failed, with Retry on failure and remembered-shell marking from `selectedShell`. Closing the submenu or picker aborts the request. A Shell option runs the same `selectShell` + parameterized open route. The view includes native icons, localised labels, `aria-keyshortcuts` and focus handling; the existing Reopen row stays first.

## Persistence and restore

`localStorage` key: `dsh.tabworkspace.v1`

```json
{ "tabs": ["conversation", "github", "weknora"], "active": "github" }
```

- Only built-in string ids are accepted; invalid entries/duplicates are dropped and both the runtime tab list and stored state share `MAX_TABS = 40`. A corrupted or hostile value falls back to a single Chat tab. If a 41st distinct panel is selected, the oldest closable panel is evicted into closed-tab history (Chat stays pinned and the newly selected panel remains active), so memory and persisted state never disagree after reload.
- Chat (`conversation`) is always the first tab and is not closable.
- On startup the runtime reads the current DSH active panel. If the page started on Chat and a saved active panel is still in the list, the runtime waits until that panel has a live `main` slot, then calls `selectPanel` to restore it. The default grace period is 2.5 s.
- After the grace period, slot-registry changes prune tabs whose main slot is no longer registered; the active tab falls back to Chat when needed.

## Tab management actions (0.2+)

- **Reorder:** HTML5 drag events live in the view. Dropping on the left or right half of a tab calls `runtime.reorderTab(id, targetId, after)`; pure `reorderTabs()` inserts the moved panel there while keeping Chat pinned at index 0. The new order goes through the same persistence path as every other state change. Dropping on Chat inserts directly after it.
- **Close others / Close to the right:** pure `closeOtherTabs()` and `closeTabsToRight()` return `{ tabs, active, select, closed }`. The controller records the closed ids, persists the new list, and calls `selectPanel()` only when the active tab was closed.
- **Reopen closed tab:** the runtime keeps an in-memory `closedStack` (max 25, deduplicated) filled by single and bulk closes and capacity evictions. `reopenClosedTab()` pops the most recent id that is still in the live `main` registry, appends it to the tabs, activates it and persists; opening a previously closed panel again through the sidebar or picker clears its stale stack entry. `hasClosedTab()` drives whether the action appears in the context menu and + picker.
- **Context menu:** rendered by the view only with applicable actions (Close for panel tabs; Close others when another closable tab exists; Close to the right when tabs follow; Reopen closed tab when history is non-empty). It closes on outside pointerdown, Escape, window blur, or action, supports Up/Down/Home/End and uses role=menu / menuitem. Opening via keyboard anchors it beside the invoking tab; Escape returns focus to that tab, and state-changing actions move focus to the resulting active tab.
- **Focus handoff:** closing with Delete/Backspace, middle click, the × button, or a context action uses the runtime's result to focus the new active tab after React commits, instead of leaving focus on `document.body`.
- **Drag/drop and drop indicators:** while dragging, the source tab is marked `data-dragging`; the current half-tab target gets `data-drop=before|after`, drawn as a 2 px insertion line. Drop/dragend resets the transient view state; a no-op move leaves state untouched.

## Layout anchoring

DSH's root is a three-column CSS grid (sidebar | main | right bar). The overlay layer spans the whole frame. The view:

1. Finds the root frame from the bar's enclosing `[data-shell-overlay]`.
2. Finds the main content column by the documented `data-global-panel` marker's parent, or by computed `grid-column-start: 2` / `grid-row-start: 1`.
3. Sets `data-dsh-tabw-center` on that column so CSS reserves exactly 36 px (`box-sizing: border-box; padding-top: 36px`). This makes existing panels, including guest-webview plugins measuring their placeholder, lay out below the strip.
4. Sizes and positions the fixed bar from the column's viewport `getBoundingClientRect()`; reads `--dsh-frame-leading-clearance` so the tab strip clears DSH's window controls when the macOS sidebar is hidden.
5. Watches with `ResizeObserver`, a frame-attribute `MutationObserver`, and `window.resize`. If DSH is still mounting, it retries with a bounded timer (up to 80 × 250 ms).
6. On unmount, removes the attribute, observers, timers and inline placement.

All listeners and DOM changes live inside the slot component effect and are removed on unmount. If the frame/column cannot be found the bar stays hidden and no padding is reserved — the standard DSH UI remains usable.

## Failure handling

- Top-level `SlotBoundary` catches an unexpected validation/render error in the bar and renders nothing (DSH stays intact).
- `IconBoundary` protects each icon supplied by another plugin; a broken icon becomes the generic panel glyph.
- DSH service access is guarded against malformed or missing sources at runtime. The Client plugin declares its required providers (`slots`, `locale`, `layout`, `sessions`, `uiSession`, `uiSession.sessionStatus`, `sidebarRight`, `sidebarRightTabs`, `shortcuts`) in `inject`, so DSH activates it after those services exist; a nonstandard composition without the session-status provider does not load this UI plugin. `webTerminals` is optional for the Shell submenu and is read defensively; missing guides hide their row and missing key lists omit their hint.
- A throwing label thunk returns an empty string, falling back to the panel id.

## Deliberate boundaries

- One tab per global panel id: DSH's `main` keyed slot is single-instance.
- Chat is one pinned tab that follows the selected session. Per-session tabs would need a different main-panel mount model and are intentionally out of 0.1.0 scope.
- The plugin does not keep arbitrary panels alive. Hidden panels follow DSH's own mount semantics; persistent guest-layer plugins (for example webview-based sidebars) keep their own behaviour.
- The plugin does not own terminal or browser tabs. It calls DSH's native right-sidebar actions; their lifetime, multiple-tab behaviour and Browser availability stay with DSH. DSH Web disables its built-in Browser sidebar by default. When a global-panel tab hides the right sidebar, the + action returns to Chat before opening the native tab because DSH only mounts the sidebar with the Conversation.

## Build and release

- `npm run build` runs `scripts/build.mjs`: esbuild (`format: cjs`, `platform: browser`, target Chrome 114, React external, CSS text loader) → wrapped in `window.__ModuleLoader__.load({ id: 'dsh-tab-workspace', factory(require) { … } })`.
- `npm run verify` = build + `node --test` + `scripts/check.mjs`. The suite includes `tests/view.test.mjs`, which loads the built client bundle with React 18, jsdom and a fake DSH context to exercise real DOM events, focus, drag reorder, localStorage restore, and running-indicator rendering and cleanup.
- CI runs `npm ci`, build, tests, check, verifies the committed artifact is current, and runs `npm pack --dry-run`.
- See [PUBLISHING.md](PUBLISHING.md) for GitHub and plugin-market release steps.