# 下一会话交接 — DSH Tab Workspace v0.5.1

更新时间：2026-12-25 12:09 +08:00  
仓库：`/Volumes/ORICO/dsh/tab-workspace`  
当前分支：`main`，`HEAD = origin/main = 90128ea`，工作树干净  
当前版本：`0.5.1`，已发布到 npm（`latest`）与 GitHub Release `v0.5.1`

## 一句话接手

v0.5.0 与 v0.5.1 均已发布。跨上下文「工作台总览」、接力「回传结果」、R1 紧凑弹窗、DSH 0.4.0-alpha.1 实机回传 E2E、深色主题和 DSH 0.3/0.4 双版本注入兼容均已落地；下一步优先补 DSH 0.3.0-rc.4 的真实 UI 验证，而不是重新实现已发布功能。

## 已验证的当前状态（2026-12-25 复跑）

- `npm test`：**104/104** 通过；`node scripts/check.mjs` 通过。最后完整 `npm run verify` 在 5c352be 上通过，客户端包 228,711 bytes。
- npm：`dsh-tab-workspace@0.5.1` 为 `latest`；该版本的 `gitHead` 是 `5c352be`。
- GitHub Release：`v0.5.1`，published 2026-12-25T03:50:46Z，非 draft、非 prerelease；发布流程 run `51719891109` 成功。
- 当前主分支比 `v0.5.1` tag 多一个纯文档提交 `90128ea docs: mark v0.5.1 released`；产品代码与 tag 一致。
- 主要本地 clone 的 DSH CLI 版本为 `0.4.0-alpha.1`。

## 提交链

```text
90128ea docs: mark v0.5.1 released
5c352be (tag v0.5.1) fix: restore DSH 0.3/0.4 compatibility and dark overview
8924ad2 docs: mark v0.5.0 released
cad7956 (tag v0.5.0) docs: verify real handoff return E2E on DSH 0.4
1b0608e fix: support DSH 0.4.0-alpha.1 service key
505cb2c feat: refine workbench overview to R1 compact prototype
742c283 feat: add workbench overview and handoff return
```

两条已推送 tag：`v0.5.0 → cad7956`、`v0.5.1 → 5c352be`。

## 已实现且已确认的产品行为

- **工作台总览**：显式呼出的只读跨上下文导航层；按上下文分组列出终端/浏览器/面板子标签，支持搜索、类型筛选、运行中提示、实时预览和键盘跳转；不移动、不合并标签。
- **R1 总览弹窗**：680×525（比初版 972×752 约小 30%），右上为 28×28 关闭 ×，底部仍保留 Esc 提示；默认不自动聚焦搜索框，点击搜索框或 ⌘K/CtrlK 后进入 09B 搜索态。R1 的浅色版按 10A/10B 还原。
- **R1 深色主题**：`src/overview/overview.css` 的浅色值已改为 `--tvo-*` token，并在 `body[data-ds-dark-theme] .tvo-panel` 下得到深暖色配色。实测主文本对比度 8.0:1–15.0:1；浅色仍是 `#FFFDF9`。
- **接力回传**：接手会话显示持久来源条和回传入口；回传弹窗可编辑摘要与附带项；确认后只向原会话追加带来源的摘要卡片。**送达后不自动继续，也不需要自动继续选项**；只有显式点击「让原智能体继续」才继续（2026-12-23 用户确认）。
- **回传限制**：每个 handoff 链接只允许一次回传，重复投递幂等；「仅保留」后仍可改点「让原智能体继续」，选择持久化到 `$DSH_HOME/state/dsh-tab-workspace/handoffs.json`。
- **DSH 0.3/0.4 双兼容**：`src/index.js` 的必选 `inject` 不再包含任一版本专属 sessionStatus key；只用可选 `ctx.inject` 子注入同时监听 `uiSession:sessionStatus`（0.4）和 `uiSession.sessionStatus`（0.3），`src/controller.js` 的 `readSessionStatusSource` 同时支持 `ctx.uiSession.sessionStatus` 与两个 guarded key，并在 provider 晚到时刷新。`engines.dsh` 为 `^0.3.0-rc.4 || ^0.4.0-alpha.1`。

## 实机验证证据

- **DSH Web 0.4.0-alpha.1 + 隔离 Chromium**：真实跑通 Latest 状态交接、接手来源条、回传弹窗预填、编辑摘要并切换附件、送达卡片、整页刷新后保留、仅保留、刷新后仍保留、显式继续后原智能体再回复一回合（2 轮 2 步），接手会话按钮变禁用「已回传」。全程未自动继续。
  - 截图：[来源条](docs/assets/v05/handoff-sourcebar-live.png)、[最终回传卡片与继续后的回合](docs/assets/v05/handoff-return-live.png)。
- **DSH 0.4.0-alpha.1 兼容/暗色 smoke**：去掉必选 sessionStatus 注入后，插件仍能加载并显示 `.dsh-tabw-bar`、`+`、工作台总览按钮；切到 `body[data-ds-dark-theme]` 后 R1 弹窗呈暗色并保持对比度。截图：[overview-dark-live.png](docs/assets/v05/overview-dark-live.png)。
- **隔离 DSH Web 0.3.0-rc.4 / 0.4.0-alpha.1 的 R1 实机测量**（2026-12-23～24）：总览面板 680×525；默认态、搜索态、面板选中态均无内部溢出；截图 [overview-live.png](docs/assets/v05/overview-live.png)、[overview-search-live.png](docs/assets/v05/overview-search-live.png)、[overview-panel-live.png](docs/assets/v05/overview-panel-live.png)。
- 详细证据与限制：[docs/VERIFICATION.md](docs/VERIFICATION.md)、[docs/v0.5/OVERVIEW-AND-RELAY.md](docs/v0.5/OVERVIEW-AND-RELAY.md)。

## 仍未完成 / 下一会话优先看

1. **DSH 0.3.0-rc.4 真实 UI 尚未复验**：版本范围已重新包含 0.3，旧版 dotted key 与晚到 provider 路径有单测，但真正跑 0.3 失败在依赖安装——`@anthropic-ai/sdk@0.129.0` 在 registry 不可用（npm ETARGET）。不要声称 0.3 已经实机通过。等依赖可获取时在隔离 0.3.0-rc.4 Web profile 复验：插件加载、会话 running 指示、总览开关。
2. **完整记录（Full record）交接模式**在 0.4 上还未实机跑；当前真实 E2E 只覆盖「最新状态（Latest）」。
3. **两个标签页并发重复确认**未实机测试（仅自动/幂等逻辑覆盖）。
4. **真实账号 Desktop 嵌入页、Desktop 原生终端/浏览器标签**未在 0.4 重跑；只在隔离 Web 完成。
5. **屏幕阅读器与性能审计**未做独立验收；深色主题本轮已验证。

## 仍待产品确认

- 总览默认排序：当前按最近使用优先，运行中只提示不置顶；是否改成运行中置顶未定。
- 同一接力链是否允许连续多次回传/最终采纳标记：当前每个 handoff link 只允许一次回传，后续未定义。

## 关键代码与文档

- 总览：`src/overview/Overview.jsx`、`src/overview/overview.css`、`src/overview/logic.js`。
- 运行状态和兼容：`src/controller.js`（`readSessionStatusSource`、`refreshSessionStatusSource`）、`src/index.js`（可选双 key `ctx.inject`）。
- 回传：`src/handoff/client.jsx`、`return-ui.jsx`、`return-logic.js`、`ledger-client.js`、`return-node.js`；宿主 `index.js`、`handoff-ledger.js`、`handoff-repo.js`。
- 测试：`tests/view.test.mjs`、`tests/controller.test.mjs`、`tests/bundle.test.mjs`、`tests/handoff-ledger.test.mjs`、`tests/handoff-return-host.test.mjs`、`tests/v05-logic.test.mjs`。
- 文档：`docs/v0.5/OVERVIEW-AND-RELAY.md`、`docs/VERIFICATION.md`、`docs/COMPATIBILITY.md`、`docs/ARCHITECTURE.md`、`CHANGELOG.md`。
- 发布流程：`.github/workflows/release.yml`，由 `git push origin v<version>` 触发（Trusted Publishing）；本机 `npm` CLI 未登录，发布靠 GitHub Actions。

## Figma

- 文件：`DSH Tab Workspace · 多标签工作区设计稿`，fileKey `clFsOfKrhgsNBU7aQp55NC`。
- 原提案页：`09 · 提案 · 工作台总览与接力回传`（page `66:30`）；09F 设计说明 `66:1271` 已更新为已确认 1 项（不自动继续）/待确认 2 项。
- R1 修订页：`10 · 修订 R1 · 总览弹窗缩小30% · 按原稿还原`（page `69:1319`）；10A `69:1320`、10B `69:1471`、修订说明 `69:1615`。
- Figma 编辑依赖本地 companion 插件连接；设计参考当前未绑定，页面内容仍在文件里。

## 常用命令

```bash
cd /Volumes/ORICO/dsh/tab-workspace
git status --short --branch
npm test                 # 104 tests
npm run verify           # build + tests + scripts/check.mjs（会重建 client.js）
npm view dsh-tab-workspace dist-tags --json
gh release view v0.5.1 --json tagName,url,isDraft,isPrerelease
```

## 注意

- 发布新版本需要同步递增 `package.json`、`package-lock.json` 并打匹配版本 tag；直接 `git push origin main` 不会发布 npm。
- 上一轮 `git push origin v0.5.1` 在 shell 里曾超时，但通过 Node child_process 执行同一 push 成功；目前本地 tag 已存在，远端 tag `v0.5.1` 存在。
- 临时隔离 DSH_HOME/Chromium/安装目录已清理；没有为测试启动的后台服务。
