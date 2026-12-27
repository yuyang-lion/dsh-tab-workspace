# 下一会话交接 — DSH Tab Workspace v0.5.2（2026-12-27 更新）

更新时间：2026-12-27 18:05 +08:00

仓库：`/Volumes/ORICO/dsh/tab-workspace`

当前发布版本：`0.5.2`（npm `latest` 与 GitHub Release `v0.5.2`，tag 与提交 `afd42c4`；仅文档维护版本，运行时产品代码与 0.5.1 相同）。

## 2026-12-27 更新：v0.5.2 发布与插件中心跟进

- **发布前一致性**：本地 `main` 干净且与 `origin/main` 同为 `0791814`；v0.5.1 的 GitHub Release 与 npm 包 SHA-512 相同，`main` 仅比 `v0.5.1` 标签（`5c352be`）多 3 个纯文档提交。
- **v0.5.2 发布**：提交 `afd42c4`（`chore(release): v0.5.2`）更新 `package.json`/`package-lock.json`、`client.js` 版本头、`CHANGELOG.md` 与 README 的 latest/发布说明；`npm run verify` 通过（104/104 测试 + 发布检查）。Release 工作流 [52091442807](https://github.com/yuyang-lion/dsh-tab-workspace/actions/runs/52091442807) 成功；GitHub Release `v0.5.2` 为正式版（非草稿、非预发布、Latest），npm `latest=0.5.2`、`gitHead=afd42c4`，带 SLSA provenance。Release 附件与 npm tarball 字节完全一致（SHA-512 `4228975e394862f0…`）；本地打包内容一致（gzip 哈希因时间戳不同）。
- **插件中心**：[awesome-dsh-plugin PR #24823](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24823) 仍为 OPEN，无 review、无标签。`check` 通过，`Submission gate` 仍是 2026-12-20 的旧失败（仓库 0.7 天，现早已满 1 天）。上游 2026-12-27 的重检运行 [52069087192](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/actions/runs/52069087192) 重跑 0 个 PR：20 个阻塞名额被更老的 PR 占满且这些 PR 超过 GitHub 30 天重跑期限，#24823 未被扫描到。已在本 PR 留言 [issuecomment-8117515586](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24823#issuecomment-8117515586) 请维护者重跑 `PR check`/`Submission gate`；未推空提交、未重提。下一步等维护者刷新/合并，随后验证 dshmarket/Discover 收录。
- **当前仓库状态**：本文件与 docs/PUBLISHING.md 的更新作为发布后文档提交推送到 `main`；不改变 npm 包内容。发布验证的剩余产品缺口沿用下面 2026-12-25 的历史记录。

---

## 2026-12-25 交接记录（历史快照）

更新时间：2026-12-25 13:10 +08:00

仓库：`/Volumes/ORICO/dsh/tab-workspace`

当前发布版本（当时）：`0.5.1`（npm `latest` 与 GitHub Release `v0.5.1`，产品代码仍与 tag `5c352be` 一致；当时没有发布新版本）。

## 一句话接手

**DSH 0.3.0-rc.4 的实机兼容悬念已经解除。** 之前失败的 `@anthropic-ai/sdk@0.129.0` 现在可从 npm 获取；2026-12-25 发布后在隔离 DSH Web 0.3.0-rc.4 中复跑了真实插件构建、总览、运行中指示和 Latest 回传全链路，均通过。0.4.0-alpha.1 也补跑了 Full record 交接、回传与运行中指示。两次复验的模型回合都使用隔离的本地 OpenAI 兼容 mock 提供方，没有使用用户凭据或远端模型；剩余缺口见下文。

## 本次接手新增验证（2026-12-25，发布后，临时隔离环境）

- **DSH 0.3.0-rc.4**：Node 24.23.0 临时 prefix 安装成功；全新 `DSH_HOME` + `web` 模板 `smoke` profile 链接本地 0.5.1，Chromium 1200×919。插件加载；插件面板标签条、终端和自动化任务子标签正常；R1 总览实测 **680×525**、2 个上下文/3 个标签/2 个正在运行、搜索 `zsh` 得到 2 项、Esc 关闭。带 Plugins 子标签时运行 12 秒回合，Chat 根标签出现 `data-running`、`aria-busy` 与 spinner，完成后清除。Latest 交接 → 来源条 → 编辑摘要并切换附件 → 回传卡片 → 整页刷新保留 → 仅保留 → 刷新仍保留继续按钮 → 显式继续新增 1 轮（源会话 2 轮 2 步变 3 轮 3 步）；显式继续前本地模型请求数不变；接手方按钮变为禁用「已回传」并跨刷新保留。
- **DSH 0.4.0-alpha.1**：全新 `DSH_HOME` + `web` 模板 `smoke` profile 链接本地 0.5.1。两轮源会话用「完整记录」交接，新会话首条提示含 `<原会话完整记录>`、两轮用户消息/助手回复与记录路径；来源条显示「完整记录」。加入 Plugins 子标签后运行 12 秒回合，Chat 根标签出现 `data-running`、`aria-busy`、spinner，完成后清除。编辑摘要回传后源会话出现卡片，保持 2 轮 2 步且不新增模型请求；刷新后卡片与「仅保留 / 让原智能体继续」仍在（此 Full record 卡片本轮未再点 Keep/Continue）。
- **模型范围**：两次复验均通过临时 `--patch` 注入本地 `TABW Mock`（OpenAI Chat Completions 兼容，流式返回）。它验证真实 DSH Host/Client、会话/状态服务、交接 ledger 与浏览器 UI，但**不是**远端模型、真实账号或凭据路径的验收。
- **证据**：详细记录在 [docs/VERIFICATION.md](docs/VERIFICATION.md) 的 `v0.5.1 — dual DSH compatibility` 小节与 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)。新增截图：[0.3 运行中根标签](docs/assets/v05/running-03-live.png)、[0.3 回传后显式继续](docs/assets/v05/return-continued-03-live.png)、[0.4 运行中根标签](docs/assets/v05/running-04-live.png)、[0.4 Full record 回传卡片](docs/assets/v05/full-record-return-04-live.png)。

## 已验证的发布与基线

- 2026-12-25 重查 npm：`latest` 为 **0.5.1**，`gitHead=5c352be`；GitHub Release `v0.5.1` 非 draft、非 prerelease，published 2026-12-25T03:50:46Z。
- 本次接手开始时 `npm test` **104/104** 通过；最终文档改动后 `npm run verify` 通过：构建、**104/104** 测试与 `scripts/check.mjs` 均通过。
- 产品代码没有改动：`package.json` 仍为 0.5.1，`engines.dsh` 仍为 `^0.3.0-rc.4 || ^0.4.0-alpha.1`；本次只更新 docs、CHANGELOG Unreleased 说明、交接文档和证据图。
- 历史 0.4 Latest 真实模型回传 E2E、0.4 暗色主题实测，以及 0.3/0.4 的兼容修复记录仍见 [docs/VERIFICATION.md](docs/VERIFICATION.md)。

## 仍未完成 / 下一会话优先

1. **真实远端模型/账号路径**：0.3 的 Latest + 回传全链路目前用本地 mock 跑通；若要对外说“真实账号 + 远端模型在 0.3 已验收”，还需在可安装的 0.3 隔离 profile 里配置真实模型重跑一次。0.4 Full record 也同样只做了本地 mock 实机。
2. **真实账号 Desktop 嵌入页、Desktop 原生终端/浏览器标签**：仍未在 0.4 重跑；0.4 Desktop 只确认过插件行与入口存在。
3. **两个标签页并发重复确认**：宿主幂等/自动测试覆盖仍在，但没有真实的双标签并发点击实测。
4. **屏幕阅读器、性能审计、Windows/Linux 与其他浏览器**：仍未做独立验收。
5. **汇总进入隔离 Web E2E 的脚本**：本轮仍用临时脚本与 agent-browser/本地 mock 驱动；把这些步骤固化成可重复脚本可降低下次成本（低优先级）。

## 仍待产品确认

- **总览默认排序**：当前按最近使用优先，运行中只提示不置顶；是否改成运行中置顶未定。
- **同一 handoff 链接多次回传 / 最终采纳标记**：当前每个链接只允许一次回传，重复投递幂等返回首次记录；链式多轮回传策略未定义。
- **0.3 支持范围**：已有真实 DSH Web 0.3.0-rc.4 的核心兼容路径证据，建议保留现有范围；如果团队要求“真实远端模型也验证通过”才算支持，则还需补上第 1 项后再最终决定。

## 主要残余风险

- 0.3 真实 Cordis 中的 legacy dotted session-status 路径已通过实机运行指示验证；但本轮模型来自本地 mock，未验证真实远端模型请求/凭据结果。
- 0.4 的运行中指示已在真实 UI 观测到，但没有单独制造“provider 晚到”的时序来区分挂载时已就绪还是晚到刷新；晚到 provider 刷新仍主要由单元测试覆盖。
- 0.3/0.4 的深层界面（Desktop 账号嵌入页、原生标签、无障碍、性能）仍缺专项验收。

## 已确认的关键行为（未变）

- **总览**：显式呼出的只读跨上下文导航；R1 弹窗 680×525，右上 28×28 关闭 ×，Esc 可关；默认不自动聚焦搜索框，点击搜索框或 ⌘K/CtrlK 进入搜索态。浅色/深色 token 已落地，深色主要文本对比度实测 8.0:1–15.0:1。
- **回传**：送达后**不自动继续**，也不需要自动继续选项；只有显式点击「让原智能体继续」才继续（2026-12-23 用户确认）。每个 handoff 链接只允许一次回传，重复投递幂等；「仅保留」后仍可再点继续，状态持久化到 `$DSH_HOME/state/dsh-tab-workspace/handoffs.json`。
- **兼容**：`src/index.js` 的必选 `inject` 不含任一版本专属 sessionStatus key；可选 `ctx.inject` 同时监听 `uiSession:sessionStatus`（0.4）与 `uiSession.sessionStatus`（0.3）；`engines.dsh = ^0.3.0-rc.4 || ^0.4.0-alpha.1`。

## Figma

- 文件：`DSH Tab Workspace · 多标签工作区设计稿`，fileKey `clFsOfKrhgsNBU7aQp55NC`。
- R1 修订页：`10 · 修订 R1 · 总览弹窗缩小30% · 按原稿还原`（page `69:1319`）；10A `69:1320`、10B `69:1471`、修订说明 `69:1615`。原提案页 09：page `66:30`，09F 设计说明 `66:1271`（已确认 1 项、待确认 2 项）。
- 设计参考当前未绑定；Figma 编辑依赖本地 companion 插件连接，页面内容仍在文件里。

## 关键代码与文档

- 运行状态和兼容：`src/controller.js`（`readSessionStatusSource`、`refreshSessionStatusSource`）、`src/index.js`（可选双 key `ctx.inject`）。
- 总览：`src/overview/Overview.jsx`、`src/overview/overview.css`、`src/overview/logic.js`。
- 回传：`src/handoff/client.jsx`、`return-ui.jsx`、`return-logic.js`、`ledger-client.js`、`return-node.js`；宿主 `index.js`、`handoff-ledger.js`、`handoff-repo.js`。
- 文档：[docs/VERIFICATION.md](docs/VERIFICATION.md)、[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)、[docs/v0.5/OVERVIEW-AND-RELAY.md](docs/v0.5/OVERVIEW-AND-RELAY.md)、[CHANGELOG.md](CHANGELOG.md)。
- 测试：`tests/view.test.mjs`、`tests/controller.test.mjs`、`tests/bundle.test.mjs`、`tests/handoff-ledger.test.mjs`、`tests/handoff-return-host.test.mjs`、`tests/v05-logic.test.mjs`。

## 常用命令

```bash
cd /Volumes/ORICO/dsh/tab-workspace
git status --short --branch
git log -n 5 --oneline --decorate
npm test                 # 104 tests
npm run verify           # build + tests + scripts/check.mjs
npm view dsh-tab-workspace dist-tags version gitHead --json
gh release view v0.5.1 --json tagName,url,isDraft,isPrerelease,publishedAt
```

## 注意

- 发布新版本需要同步递增 `package.json`、`package-lock.json` 并打匹配版本 tag；只改文档或 `git push origin main` 不会发布 npm。
- 本轮临时 DSH 0.3/0.4 安装、隔离 `DSH_HOME`、本地 mock 提供方和两个 headless Chromium 会话均已清理；没有留下测试服务或隔离数据。
- 本轮只做了文档与证据图更新，没有产品代码改动；改动已提交到本地 `main`（未 `git push`）。当前分支/提交状态以 `git status --short --branch` 与 `git log -n 3 --oneline --decorate` 为准。
