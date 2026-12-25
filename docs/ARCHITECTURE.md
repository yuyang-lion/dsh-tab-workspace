# Architecture

DSH Tab Workspace is a **client-only DSH Web UI plugin**. It contributes one entry to the `shell.overlay` list slot and observes DSH's existing main-panel selection; it never replaces the layout, registers a main panel, or adds model-facing tools.

> **v0.4 planning note (2026-12-21):** this page documents the released v0.3.0 baseline plus the earlier unreleased central native-actions increment. The next version moves to context-scoped tabs and a strict HostPort/fail-open boundary; see [docs/v0.4/README.md](./v0.4/README.md), [SPEC](./v0.4/SPEC.md) and [RISK-ASSESSMENT](./v0.4/RISK-ASSESSMENT.md). The code has not been refactored yet; do not treat the current architecture as satisfying the v0.4 upgrade contract.

## Source map

| File | Responsibility |
|---|---|
| `src/index.js` | DSH plugin entry: declares required `inject = ['slots', 'locale', 'layout', 'sessions', 'uiSession', 'sidebarRight', 'sidebarRightTabs', 'shortcuts', 'uiWorkspace', 'modelDirectories', 'uiConversation']`; the version-specific session-status provider is an optional child injection for both DSH keys. Registers locale dictionaries, starts the runtime and contributes the overlay slot entry. |
| `src/native-tabs.js` | Unreleased main-area host for DSH's reused terminal/browser body components; dynamic main-slot registrations, native hook adapters, terminal retention and disposal. |
| `src/controller.js` | Runtime state: mirrors `layout.panelInfo` into `{ tabs, active }`, persists changes, wires/unwires subscriptions, restores the active tab, prunes unregistered panels, builds the panel catalog, derives current-session/subagent activity for `isTabRunning(id)`, exposes effective DSH native terminal/browser actions and delegates opens/shell discovery. |
| `src/state.js` | Pure, DOM-free helpers: normalization, storage parsing/serialization, open/close/prune/restore transitions, safe label resolution. |
| `src/view.js` | React tab strip, pinned Chat tab (normal Chat glyph or animated running ring), `+` picker with the native terminal/browser group and Shell submenu, keyboard handling, focus/escape handling, error boundaries, geometry effect. |
| `src/layout.js` | Defensive discovery of DSH's main content column inside the root grid. |
| `src/i18n.js` | Locale namespace `tabWorkspace` with `zh` and `en` strings. |
| `src/styles.css` | Component styles using DSH alias tokens only. Imported as text by the build. |
| `scripts/build.mjs` | esbuild bundle → `client.js` in DSH `window.__ModuleLoader__.load({ id, factory })` form. |
| `scripts/check.mjs` | Repository/release readiness assertions. |
| `tests/` | `node:test` tests for state helpers, controller integration (including session/subagent activity and central native tab registration/lifecycle), layout, the built bundle shape, and the built React UI under jsdom. |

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

## Native terminal/browser main tabs (unreleased)

After user review corrected the original prototype, `+` → New terminal / New browser creates real tabs in **this central top strip** backed by DSH's own terminal/browser bodies. It never calls a right-sidebar open method and never switches to Chat. The public entry conditions remain DSH-driven: a kind appears only when `ctx.sidebarRightTabs.get(kind).guide` contains `id: 'new'`; effective hints/aria come from `shortcuts.catalog` (`terminal.new`, `browser.new`). The runtime also reads live body entries from `ctx.slots.entriesOfSlot('sidebar.right.pane.tab')` (DSH's registered terminal/browser tab bodies) and only creates when such an entry exists. Reusing those bodies is a version-specific pre-1.0 integration: it was built and measured against the installed DSH 0.3.0-rc.4.

The host lives in `src/native-tabs.js`. `createNativeTabsHost(ctx, callbacks)` allocates ids `tabw:terminal:N` / `tabw:browser:N`, creates a per-occurrence native model, and registers a dynamic root-scoped `main` keyed slot entry with `ctx.slots.register({name:'main', key:id}, Panel)`. Registering a main entry makes DSH treat the new occurrence as a normal central panel; `ctx.layout.selectPanel(id)` displays it below the strip inside DSH's existing `.mainPanel`. Closing the tab disposes that registration, aborts the occurrence's AbortSignal, and releases its DSH resource. The slot entry's label is only metadata; the strip renders localized terminal/browser labels and icons itself.

- **Terminal:** the host asks `ctx.webTerminals.view(sessionId, id, contentId, undefined, shellPath)` for a real `TerminalView`, then mounts DSH's registered terminal body component with the equivalent of its normal slot props: a synthetic `useTabInfo` backed by the tab's AbortSignal and `tab.actions` adapters, `useTerminal` bound to the TerminalView state observable, `useTheme` bound to `ctx.theme.getTheme()`/`theme/change`, `view(key)`, and the `sidebarTerminal` translator. Clicking the native body's New/reconnect actions is routed back through the host to create another central tab. An explicit Shell choice still calls `webTerminals.selectShell(path)` and passes `shellPath` into `view`; closing calls `webTerminals.close(sessionId, id, contentId, view.id)`.
- **Terminal retention:** DSH's terminal plugin keeps its window holds in sync by calling `webTerminals.retainTabs` with only sidebar-owned terminal occurrences. The host temporarily wraps that method so calls pass the union of DSH's original list and live central-terminal tabs (same sessionId/tabId/contentId shape), then calls it when a central terminal is added/removed. On stop it restores the original method and the sidebar list. Without this retention bridge DSH would release a main-terminal hold on the next right-sidebar layout change. The live check confirmed a terminal survives closing a sibling and remains interactive.
- **Browser:** the host invokes DSH's registered browser body component with the native controller returned by the browser entry's `inject(sessionId, store.actions)`: `mount/loadUrl/restore/goBack/goForward/reload/setSandbox`, the keyed `browserState` hook and the store's state/actions. It prefers DSH's live renderer-owned session store through its slot binding so existing right-sidebar browser tabs share the same actions; if that private binding is unavailable it falls back to a local live store with the same interface. Artifact requests from a page (`tab.actions.openTab('browser', {params:{url}})`) become another central browser tab.
- **Lifecycle and persistence:** native ids join the same in-memory `tabs` order and `active` state, so the top strip, selection, drag and close rules treat them consistently. They are deliberately **live-only**: `persist()` filters native ids out and saves Chat as active while a native tab is active; reload drops any native ids, and `recordClosed`/reopen excludes them. `closeTab`, Close others/to the right, registry pruning and `stop()` dispose removed native occurrences and their main registrations. `nativeActions` itself remains derived DSH metadata; the snapshot needs no new service because the new tab id is already in `tabs`. Failure to find a native body or register a main panel returns false without adding a tab. The panel wrapper catches render errors with the localized unavailable state.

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
- DSH service access is guarded against malformed or missing sources at runtime. The Client plugin declares only cross-version required providers in `inject` (`slots`, `locale`, `layout`, `sessions`, `uiSession`, `sidebarRight`, `sidebarRightTabs`, `shortcuts`, etc.). The session-status provider is optional: `apply(ctx)` registers `ctx.inject` children for both `uiSession:sessionStatus` (0.4) and `uiSession.sessionStatus` (0.3) and calls `runtime.refreshSessionStatusSource()` when either arrives. `readSessionStatusSource(ctx)` checks the nested `ctx.uiSession.sessionStatus` and both guarded service keys. This restores activation on both 0.3.0-rc.4 and 0.4.0-alpha.1; a composition without the provider still loads, with running hints dependent on the remaining summary fallback. `webTerminals` is optional for the Shell submenu; missing guides hide their row and missing key lists omit their hint. A missing native body entry, failed main-slot registration or terminal/browser render error fails closed (no tab or a localized fallback) without taking down the strip.
- A throwing label thunk returns an empty string, falling back to the panel id.

## Deliberate boundaries

- One tab per global panel id: DSH's `main` keyed slot is single-instance.
- Chat is one pinned tab that follows the selected session. Per-session tabs would need a different main-panel mount model and are intentionally out of 0.1.0 scope.
- The plugin does not keep arbitrary panels alive. Hidden panels follow DSH's own mount semantics; persistent guest-layer plugins (for example webview-based sidebars) keep their own behaviour.
- Terminal and browser **body implementations** remain DSH's (not reimplemented by this plugin); the plugin owns only the central tab occurrence registration and its live host lifecycle. It reuses DSH's registered body components and controller/store injection and must be rechecked on DSH upgrades. DSH Web still disables its built-in Browser sidebar guide by default. The right sidebar is untouched and not opened by these actions.

## Build and release

- `npm run build` runs `scripts/build.mjs`: esbuild (`format: cjs`, `platform: browser`, target Chrome 114, React external, CSS text loader) → wrapped in `window.__ModuleLoader__.load({ id: 'dsh-tab-workspace', factory(require) { … } })`.
- `npm run verify` = build + `node --test` + `scripts/check.mjs`. The suite includes `tests/view.test.mjs`, which loads the built client bundle with React 18, jsdom and a fake DSH context to exercise real DOM events, focus, drag reorder, localStorage restore, and running-indicator rendering and cleanup.
- CI runs `npm ci`, build, tests, check, verifies the committed artifact is current, and runs `npm pack --dry-run`.
- See [PUBLISHING.md](PUBLISHING.md) for GitHub and plugin-market release steps.
