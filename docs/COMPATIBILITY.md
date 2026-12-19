# Compatibility

Latest verification date: 2026-12-19.

| DSH version | Surface | Status | Notes |
|---|---|---|---|
| 0.3.0-rc.4 | DSH Desktop, macOS | **Verified (0.1.0 baseline)** | Manual smoke on the live app; 31 automated tests for 0.2.0 pass. Pointer-driven 0.2 actions still need a quiet-window manual smoke; see [VERIFICATION.md](VERIFICATION.md) |
| 0.3.0-rc.4 | DSH Web | Not tested | The code path is client-side only; a web smoke run is still needed |
| 0.3.0-rc.4 | DSH Desktop, Windows / Linux | Not tested | CSS handles a Windows caption row, but no host smoke was run |
| Other releases | All | Not claimed | `engines.dsh` is `^0.3.0-rc.4` |

## Required DSH client services and slots

| Contract | Use |
|---|---|
| `shell.overlay` (root list slot) | Always-mounted tab bar plus reserved overlay placement |
| `ctx.slots.entriesOfSlot('main')` / `ctx.slots.entriesOfSlot('sidebar.panellist')` | Panel availability, titles, icons, ordering |
| `ctx.slots.subscribe('main' \| 'sidebar.panellist', …)` | Refresh metadata and prune unregistered tabs |
| `ctx.layout.panelInfo.getSnapshot().activePanelId` / `.subscribe(…)` | Mirror DSH selection into tabs |
| `ctx.layout.selectPanel(id)` (or `null` for Chat) | Switch panels from tabs and picker |
| `ctx.locale.register` / `ctx.locale.subscribe` | Localized strip labels |
| DOM markers `[data-shell-overlay]`, `[data-global-panel]`, `[data-sidebar-collapsed]` and CSS variable `--dsh-frame-leading-clearance` | Layout anchoring and window-control clearance |
| DSH CSS tokens `--dsw-alias-*` | Theme integration |

## Before widening the declared range

1. Run `npm run verify`.
2. Install the built bundle in a disposable profile running the new DSH release.
3. Run the manual checklist in [VERIFICATION.md](VERIFICATION.md) — especially macOS collapsed sidebar, right bar open, and restart persistence.
4. Update the table, `CHANGELOG.md`, and `engines.dsh` only after the candidate passes.

DSH exposes these APIs to client plugins but is still pre-1.0. Treat every DSH upgrade as a compatibility event; the layout discovery and service guards are designed to fail soft, not to guarantee forward compatibility.