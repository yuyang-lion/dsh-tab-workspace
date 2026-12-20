# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.3.x | Yes (public preview) |
| Unreleased working tree after 0.3.0 | No released version yet |
| Older or unlisted builds | No |

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting: **Security → Advisories → Report a vulnerability** in this repository. Include the affected version, DSH version/OS, reproduction steps and impact. You should receive an acknowledgement within a few business days.

## Security model and boundaries

- DSH Tab Workspace is client-side UI code. It opens no sockets, starts no processes directly, and adds no Host tools, prompts or session events.
- It uses the DSH client services `ctx.slots`, `ctx.locale`, `ctx.layout`, `ctx.sessions.list`, `ctx.uiSession.sessionStatus`, `ctx.sidebarRight`, `ctx.sidebarRightTabs`, `ctx.shortcuts`, `ctx.theme` and optional `ctx.webTerminals`. It calls `ctx.layout.selectPanel()` to switch existing main panels and temporarily registers a `main` slot entry for each New terminal / New browser tab. Those entries mount the terminal/browser body component already registered by DSH's own sidebar plugins; no third-party code is fetched. Any terminal process or browser page is launched by DSH's own terminal/browser services after the user chooses that action, under DSH's permissions and lifecycle. The Shell submenu reads only shell names/paths and the remembered selection.
- The running indicator reads existing in-memory session running facts and the current session’s subagent catalog solely to render Chat activity. It does not read message content, call the network or Host tools, or persist activity. Native actions add no network request, tab-workspace storage key or message-content read.
- It renders the icon components supplied by already-installed DSH plugins inside an error boundary. Installing this plugin does not itself add scripts from third parties.
- Persisted data is limited to tab ids, their order and the active tab id in `localStorage` at key `dsh.tabworkspace.v1` under the DSH Web origin. It does not persist conversation content, credentials or file data.
- Clearing the key or uninstalling the plugin removes the tab strip and its dynamic main-panel entries; live native tabs owned by this plugin are closed. No other persisted DSH settings or conversation data is modified.
- DSH plugin code runs with the permissions of the DSH process. This is a general property of DSH plugins and not specific to Tab Workspace; only install plugins and bundles you trust.