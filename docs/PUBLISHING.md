# Publishing runbook

This is the maintainer checklist for releasing the plugin and getting it discovered in DSH.

## Where DSH plugins are published

As of DSH 0.3.0-rc.4 there is **no official built-in plugin index**; the official Discover tab only reads index sources a user adds by URL. The paths that matter:

1. **This GitHub repo** — source, releases and release notes (the canonical home).
2. **npm** — makes `dsh-tab-workspace` installable by name from the DSH Plugins page and is what community indexes read.
3. **awesome-dsh-plugin** — a curated GitHub list. Its derived format-1 index powers `dshmarket` (the popular Plugin Market tab in DSH) and is also available as a Discover index source. Submission is one YAML file in a PR.
4. **Our own format-1 `index.json`** — can be added manually under Plugins → Discover → Index sources.

Reference: [DSH plugin index guide](https://github.com/deepseek-ai/deepseek-harness/blob/main/docs/user/guide/plugin-market.zh.md), [awesome-dsh-plugin contributing guide](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md), [dshmarket](https://github.com/dsh-market/dsh-market).

## 0. Pre-flight

- [ ] `npm ci && npm run verify` is green.
- [ ] CHANGELOG has an entry for the exact version; package.json version matches the intended tag.
- [ ] `npm whoami` works, or npm Trusted Publishing is configured for this GitHub repo (the local workstation may not be logged in to npm yet).
- [ ] GitHub repo is public; description and topics are set; CI is green on `main`.
- [ ] For the awesome-list PR: repository is **at least 1 day old** and has topic `dsh-plugin`.

## 1. GitHub release + npm

```sh
npm run verify
git status --short                 # should be clean
git tag -a v0.1.0 -m "dsh-tab-workspace v0.1.0"
git push origin main --follow-tags
```

Pushing a `v*` tag runs `.github/workflows/release.yml`: it rebuilds, tests, packs a `.tgz` and creates a GitHub Release with generated notes. Wait for the run to pass.

Publish the exact tested version to npm (after `npm login`, or via a trusted-publishing CI job):

```sh
npm publish --access public --provenance
```

Verify from a **disposable DSH profile**: install `dsh-tab-workspace@<version>` (explicit version is important: pnpm may defer brand-new releases for 24h), enable it and run [VERIFICATION.md](VERIFICATION.md).

## 2. Own Discover index (optional but recommended)

Host a valid format-1 `index.json` at a stable HTTPS URL (GitHub Pages or jsDelivr is more reliable than raw GitHub in some networks). Minimal shape:

```json
{
  "format": 1,
  "title": { "en": "DSH Tab Workspace", "zh": "DSH 多标签工作区" },
  "plugins": [
    {
      "name": "dsh-tab-workspace",
      "title": { "en": "DSH Tab Workspace", "zh": "DSH 多标签工作区" },
      "description": { "en": "Browser-style tabs for DSH global panels.", "zh": "为 DSH 全局面板提供浏览器式多标签栏。" },
      "icon": "https://raw.githubusercontent.com/yuyang-lion/dsh-tab-workspace/main/assets/icon-180.png",
      "author": "yuyang-lion",
      "homepage": "https://github.com/yuyang-lion/dsh-tab-workspace#readme",
      "repository": { "url": "https://github.com/yuyang-lion/dsh-tab-workspace" },
      "versions": [
        { "version": "1.0.0", "publishTimestamp": 1797638400, "source": { "type": "npm" }, "engines": { "dsh": "^0.3.0-rc.4" } }
      ]
    }
  ]
}
```

Replace `publishTimestamp` with the actual Unix seconds from the npm release and keep it in sync with the published version. Validate it against `@deepseek-ai/dsh-plugin-market-index` before hosting. Add the URL to the README as an optional “Add this index source” step.

## 3. Community Plugin Market via awesome-dsh-plugin

Submit this only after a stable release is on npm (the intended listing version is `1.0.0`) and the repo is more than 24 hours old. Do not submit a preview before the release is installable.

Open a PR adding exactly one file, `data/plugins/yuyang-lion__dsh-tab-workspace.yml`:

```yaml
url: https://github.com/yuyang-lion/dsh-tab-workspace
name: yuyang-lion/dsh-tab-workspace
category: ui
description:
  en: Browser-style tabs for DSH global panels with switching, closing, a + picker, and local persistence.
  zh: 为 DSH 全局面板提供浏览器式标签栏，支持切换、关闭、+ 选择和本机持久化。
icon: https://raw.githubusercontent.com/yuyang-lion/dsh-tab-workspace/main/assets/icon-180.png
```

Notes:

- The icon must be a GitHub-hosted **raster** (our `assets/icon-180.png`) — SVG is not accepted by the list. `icon.svg` remains the DSH plugin-manager icon.
- Do not edit generated READMEs; one YAML file is the whole submission.
- Use the PR description to mention the DSH version tested and that the plugin is client-only / no network.
- After merge, dshmarket and its Discover index usually pick up the catalogue within a day. Verify by searching the market in a clean DSH profile and installing from it.

## 4. Post-release verification

- [ ] GitHub Release exists and includes `dsh-tab-workspace-<version>.tgz`.
- [ ] `npm view dsh-tab-workspace version` returns the release.
- [ ] A clean DSH profile installs by name, enables the bundle, and shows the tab strip.
- [ ] Own Discover index source lists the plugin; install works from it.
- [ ] dshmarket shows the plugin after the awesome-list PR merges; install works from it.
- [ ] README install section reflects what is actually live.
