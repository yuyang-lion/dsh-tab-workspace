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
- [ ] npm Trusted Publishing is configured for `yuyang-lion/dsh-tab-workspace`: provider GitHub Actions, workflow filename `release.yml`, environment blank, **npm publish** allowed. The package owner or an npm account with publish access must configure this at npmjs.com → package → Settings → Trusted publishing.
- [ ] GitHub repo is public; description and topics are set; CI is green on `main`.
- [ ] For the awesome-list PR: repository is **at least 1 day old** and has topic `dsh-plugin`.

## 1. GitHub release + npm

```sh
npm run verify
git status --short                 # should be clean
VERSION="$(node -p "require('./package.json').version")"
git tag -a "v$VERSION" -m "dsh-tab-workspace v$VERSION"
git push origin main "v$VERSION"
```

Pushing a `v*` tag runs [`.github/workflows/release.yml`](../.github/workflows/release.yml). The job:

- checks that the tag is exactly `v<package.json version>` before doing any external work;
- installs Node 24 and npm 11.21.3 (the minimum for OIDC is Node 22.14 / npm 11.5.1), then runs `npm ci`, `npm run verify`, and `npm pack`;
- creates or updates the GitHub Release with the tarball and generated notes;
- publishes the exact tagged version to npm with `npm publish --access public --provenance`. Authentication is the short-lived GitHub OIDC token; no `NPM_TOKEN` secret is required or stored.

Wait for the Release workflow to finish successfully. Verify the release and its provenance from a fresh shell:

```sh
gh run list -R yuyang-lion/dsh-tab-workspace --workflow release.yml --limit 3
npm view "dsh-tab-workspace@$VERSION" version dist.integrity dist.attestations --json
```

Then verify from a **disposable DSH profile**: install `dsh-tab-workspace@<version>` (explicit version is important: pnpm may defer brand-new releases for 24h), enable it and run [VERIFICATION.md](VERIFICATION.md).

### One-time bootstrap (already completed for 0.2.0)

npm only accepts a Trusted Publisher configuration for a package that already exists. The package was therefore bootstrapped once by publishing the v0.2.0 tarball with a short-lived granular access token. That token must be revoked after the Trusted Publisher connection is validated. Do not add it to GitHub secrets or repeat this for later releases: 0.2.1 and onward are published by the tag workflow through OIDC, which npm automatically records with provenance for a public repository and public package.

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

Submit only after the chosen release is on npm and installable. The submission was originally opened against **v0.3.0**; the current npm `latest` is **v0.5.2** (released 2026-12-27). The repository must be more than 24 hours old. The repository was created at `2026-12-19T12:04:39Z`, so PR #24823 was opened at about 15 hours of age. It crossed the 1-day threshold at `2026-12-20T12:04:39Z`; the gate says the age verdict should refresh through upstream's scheduled re-check without a new commit. Check the dated status below rather than assuming the verdict has refreshed.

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

### Submission status — checked 2026-12-27

- [awesome-dsh-plugin PR #24823](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24823) remains **OPEN**, `mergedAt: null`, head `3e4c0cd011a6dfcc328801202d9a07ea00d8ad30`, with no labels and no reviews. It still adds only `data/plugins/yuyang-lion__dsh-tab-workspace.yml`; upstream `main` still returns 404 for that path, so the plugin is **submitted, not listed**.
- Checks have not changed since 2026-12-20: `check` is **SUCCESS**; `Submission gate` is **FAILURE** on the stale repository-age rule ("0.7 days old (needs 1)"), which is no longer true. The automatic re-check has not refreshed it: latest scheduled `Re-check gated submissions` run [52069087192](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/actions/runs/52069087192) (2026-12-27 06:29Z) reported `re-queued 0 pull request(s) (20 blocked, 11 to re-validate, 95 stale-pass candidates)`. Its 20 blocking slots were filled by older PRs whose runs are past GitHub's 30-day re-run limit, so #24823 never reached that pass.
- On 2026-12-27, v0.5.2 was released to GitHub and npm (`latest`). A [PR comment](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24823#issuecomment-8117515586) was posted asking a maintainer to re-run `PR check` / `Submission gate`; no empty commit was pushed and the PR was not resubmitted. Remaining blockers: an upstream manual re-run/refresh of the stale gate verdict and maintainer review/merge.
- Catalogue lookup on 2026-12-27: `https://dshmarket.com/index.json` returned HTTP 200 with zero matches for `dsh-tab-workspace` or `yuyang-lion`, and the upstream `main` entry path is still 404. The installed DSH was `0.4.0-rc.1`; its bundled `docs/user/guide/plugin-market.zh.md` still says DSH ships no built-in index sources, so this awesome-list PR remains the route to dshmarket/Discover.

### Submission status — checked 2026-12-21 (historical)

- Opened [awesome-dsh-plugin PR #24823](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24823) from the `yuyang-lion/awesome-dsh-plugin` fork, branch `add-yuyang-lion-dsh-tab-workspace` (head commit `3e4c0cd011a6dfcc328801202d9a07ea00d8ad30`, unchanged). At the 2026-12-21 check it is **OPEN**, `mergedAt: null`, with no labels, no comments and no reviews. The diff still adds only `data/plugins/yuyang-lion__dsh-tab-workspace.yml` (+7 lines); that path is 404 on upstream `main` (GitHub contents API) and exists only on the PR branch.
- Checks are unchanged since 2026-12-20: `check` **SUCCESS** at `04:05:36Z`; `Submission gate` **FAILURE** at `04:07:21Z`. The gate output is only the repository-age rule: "repository is 0.7 days old (needs 1)"; it says the check re-runs by itself and should clear, with "No need to resubmit, push, or close and reopen; the age bar is the only thing failing here." The repository crossed the 1-day threshold at `2026-12-20T12:04:39Z`, so age is no longer an obstacle, but our check-run has not been refreshed.
- Upstream's latest scheduled "Re-check gated submissions" run [50703108220](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/actions/runs/50703108220) started at `2026-12-21T00:46:50Z` (log ended around `00:49:08Z`). Its log does not mention #24823; it reports `re-queued 17 pull request(s) (20 blocked, 11 to re-validate, 111 stale-pass candidates)`. No new `Submission gate` check-run exists for our head SHA yet. The remaining blockers are an upstream re-check to clear the stale age verdict and a maintainer merge; do not push or resubmit just for the age gate (its message says not to).
- Catalogue lookup on 2026-12-21 around `01:05Z`: `https://awesome-dsh-plugin.com/plugins.json` returned HTTP 200 (16,706 plugins, `updated: 2026-12-20`) and `https://dshmarket.com/index.json` returned HTTP 200 (8,685 entries); both had **zero matches** for `dsh-tab-workspace` or `yuyang-lion`. The `awesome-dsh-plugin.com/index.json` copy and jsDelivr `dsh-plugin-catalog/index.json` also had zero matches. So dshmarket cannot find or offer it for install yet; the plugin is **submitted, not yet listed**. npm `dsh-tab-workspace@0.3.0` remains published and separately installable; that is not evidence of a market listing.
- Official DSH guides currently describe no built-in index source (users add one in Discover). dshmarket reads the awesome-dsh-plugin catalogue, so this is the practical DSH plugin-market submission route; there is no first-party DeepSeek submission endpoint as of this check.

## 4. Post-release verification

- [ ] GitHub Release exists and includes `dsh-tab-workspace-<version>.tgz`.
- [ ] `npm view dsh-tab-workspace version` returns the release.
- [ ] `npm view dsh-tab-workspace@<version> dist.attestations` shows the provenance attestation and the Release workflow run succeeded using OIDC.
- [ ] A clean DSH profile installs by name, enables the bundle, and shows the tab strip.
- [ ] Own Discover index source lists the plugin; install works from it.
- [ ] dshmarket shows the plugin after the awesome-list PR merges; install works from it.
- [ ] README install section reflects what is actually live.
