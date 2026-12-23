# 交接说明 — DSH Tab Workspace v0.4 本地候选实现（历史快照）

> **历史快照（2026-12-21）：下文关于 HEAD、未提交工作树和 54 项测试的描述已过时。** 2026-12-22 已提交 v0.4；2026-12-23 合并 `dsh-agent-handoff` 并达到 72/72 测试。当前状态见 [IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md)、[AGENT-HANDOFF.md](../AGENT-HANDOFF.md) 与仓库 git 状态。

> 交接时间：2026-12-21 14:37（Asia/Shanghai；第二轮更新）
>
> 用途：在新的会话里继续本任务。先读本文，再按需读 [IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md) 与 `docs/v0.4/` 的 PRD/SPEC。

## 0. 最高优先级约束

- **未经用户明确命令，不得执行任何 `git commit`、`git push`、开 PR 或发布 npm / GitHub Release。** 用户已明确要求：代码只留在本地。
- 当前仓库是 dirty working tree：所有 v0.4 实现都未提交。不要 reset、checkout、stash、清理或覆盖这些改动。
- 不要 bump 版本 / 改 npm latest / 发版，除非用户明确授权。
- 工作目录：`/Volumes/ORICO/dsh/tab-workspace`。分支 `main`，`HEAD` = `origin/main` = **`8f92f3c`**（docs: plan v0.4 context tabs and DSH upgrade resilience）。实现改动全部在 `HEAD` 之上的未提交工作树。
- 全程用简体中文回复。用户说话直接，先做/先测再汇报；不要写“已通过”除非真的跑过。

## 1. 任务是什么

给 DeepSeek Harness（DSH）做客户端插件 **DSH Tab Workspace**。已发布 npm `dsh-tab-workspace@0.3.0` 是旧模型；当前本地候选实现改成用户最终确认的 **左侧上下文标签工作区（v0.4）**。

已确认的产品规则（Figma 06 最终稿）：

1. **左侧选中的菜单或会话 = 当前上下文。** 每个 `panel:<panelId>` / `conversation:<sessionId>` 各自拥有标签布局。
2. 中间顶部只显示**当前上下文的根标签 + 它自己通过 `+` 新增的子标签 + `+`**；别的上下文的标签不出现。
3. 切走只隐藏，不关闭/销毁；切回恢复该上下文的子标签、顺序和上次活动项（D-01）。同上下文再点左侧项回到根。
4. `+` 新增只属于当前上下文：终端、浏览器、当前可用的全局面板子标签。`+` 添加的 GitHub 与左侧 GitHub 菜单是两个不同上下文，不合并。
5. **会话根视图**保持 DSH 原生标题、PTC、右侧工具区；只通过官方 `conversation.session.header.actions` slot 加 `+` 和已有子标签 chips。**去掉重复的「对话」次级导航项**，其余次级导航（轨迹/上下文/编队/统计/…）由 DSH 原生保留。
6. 常态全局面板上下文用中央顶部插件标签条（根标签钉定 + 子标签 + `+`，中央内容下移 36px）。
7. 原生终端/浏览器 live-only：同一页面内跨上下文切换保留；整页刷新/重启/关闭/停用释放，不持久化、不进重开历史。
8. 新存储键 `dsh.tabworkspace.contexts.v1`；旧键 `dsh.tabworkspace.v1` 不读、不写、不自动导入。

最终原型：[Figma 06 提案 · 标签跟随左侧上下文](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)。规划文档在 `docs/v0.4/`（README/PRD/SPEC/DEVELOPMENT-PLAN/TEST-PLAN/RISK-ASSESSMENT）。实际代码和计划有偏差，以 [IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md) 为准。

## 2. 当前实际实现（全部未提交）

### 修改的源码

| 文件 | 现状 |
|---|---|
| `src/state.js` | 重写为纯上下文模型：children/active/根隐式、切换恢复、同上下文回根；关闭活动子标签「右→左→根」、关闭其他/右侧、reorder、仅 panel 的 per-context 重开栈（25）；容量 12 子标签/上下文、64 持久化上下文、6 live 原生/窗口。schema 1 独立存储、旧键隔离、损坏/未来 schema 回退。 |
| `src/controller.js` | 重写。捕获左侧 DOM 点击/键盘为 left-nav（session 行 `data-row-key="session:"`；全局面板按钮按 catalog label 匹配）；运行时持有逻辑 activeContext，区别于 `layout.activePanelId`。`uiWorkspace.openSession` 切会话；`ctx.layout.selectPanel` 展示面板/子标签；防回声/applyingHost；裁剪失效面板；running 指示；per-context closedStack；`openPanelChild` / `openNativeAction`；逻辑左侧高亮覆盖；完整清理。 |
| `src/view.js` | 重写。Overlay strip；`ConversationHeaderActions` 通过 `conversation.session.header.actions` slot 注册；共享 `PlusControl`/`PickerMenu`；**Picker 用 `react-dom` `createPortal` 到 `document.body` + `position: fixed`（根据 + 按钮 rect 计算；订阅 resize/scroll）**，因为 DSH header `.titleCluster` 有 `overflow: clip` + `mask-image`，旧 absolute 菜单被裁掉导致用户点击 + 看似无反应。 |
| `src/native-tabs.js` | 复用 DSH 原生 terminal/browser body/inject/controller；`create(kind,{sessionId})` 显式指定会话。**不再赋值/包装 `webTerminals.retainTabs`**；改为保留一个订阅 `sidebarRight.openTabs` 的 union（立即 + microtask 重提），停止时清掉。仍保留浏览器 store 的私有路径 `slots._scopes` → `_host().storeOf` 作为优先，失败 fallback local live store（未解决的兼容性债务）。 |
| `src/index.js` | 注册两个贡献，共享同一 runtime：`shell.overlay` id `tab-workspace-bar`（order 100）和 `conversation.session.header.actions` id `tab-workspace-context-actions`（order 100）。inject：`slots, locale, layout, sessions, uiSession, uiSession.sessionStatus, sidebarRight, sidebarRightTabs, shortcuts`。 |
| `src/i18n.js` | 中文/英文上下文标签和 Picker 文案（如 `pickerHeading: 添加到当前上下文`、`newTab: 新建标签页`）。 |
| `src/styles.css` | 插件前缀样式；隐藏 DSH `[data-conversation-tabs] > [role="tab"]:first-child`（固定内置 `chat` view tab）；header group/chips 样式；逻辑侧栏高亮覆盖属性样式；`[data-dsh-tabw-center=true] padding-top:36px`。 |
| `scripts/build.mjs` | `external: ['react', 'react-dom']`；生成 `client.js`。 |
| `package.json` | `dsh.client.external: ["react-dom"]`；description 改为 v0.4 local candidate；**version 仍是 `0.3.0`**。 |
| `client.js` | 由 `npm run build` 重新生成，最终 **74,375 bytes**；不要手改。 |

### 测试与文档（也在未提交工作树）

- 重写了 `tests/state.test.mjs`（13）、`tests/controller.test.mjs`（20）、`tests/view.test.mjs`（15，含 portal 回归与 anchor 定位/夹取/resize-scroll/外部点击/Esc 焦点回归）、`tests/bundle.test.mjs`（2）；`tests/layout.test.mjs`（4）保留。共 **54 项**。
- `docs/v0.4/IMPLEMENTATION-NOTES.md` 是当前实现范围、偏差、实测/未测证据的权威记录（untracked）。
- 同批改了 `CHANGELOG.md`（Unreleased）、`README.md`/`README.zh.md` 顶部本地候选提示、`docs/VERIFICATION.md`、`docs/COMPATIBILITY.md`、`docs/v0.4/README.md`，都按“本地候选/未发布/未提交”更新。

## 3. 已验证结果（实际跑过）

- `npm run verify`：**54/54** 测试通过 + `scripts/check.mjs` 通过；`client.js` 74,375 bytes，sha256 `c5013839571c197165320316fd9d6d28172b2e6c7528d08a86e09470437bbe70`。
- Node **20.20.2 / 22.22.1 / 24.23.0** 同一套测试均 54/54（Node 20 注意清理 `tests/._*.mjs` AppleDouble 旁文件，见 §5）。
- GitHub CI 没跑新代码（因为未提交，符合用户要求）；远端 `main` 仍是 `8f92f3c`，无本地 commit/ahead。
- 隔离 **DSH Web 0.3.0-rc.4 + driver-owned Chromium (macOS)**，临时 `DSH_HOME=/tmp/tabw-native-actions`，profile `native-check`（本地 link 到工作树，enable 内置 browser）：
  - 空白会话 hero 不出现多余插件条；点左侧「插件」出现中央 strip 根 `插件` + `+`；center padding-top 36px；
  - `+` 菜单文案/分组正确（添加到当前上下文、创建终端/浏览器…、新建内容、新建终端/新建浏览器/自动化任务；排除当前根插件，已开项不会重复）；
  - `+ → 新建终端`：真实 zsh prompt 在中央终端显示；切左侧「自动化任务」后只剩它自己的根+`+`；切回「插件」终端子标签/真实终端仍活（retention 用订阅 union，不 monkeypatch）；
  - `+ → 新建浏览器`：显示原生地址栏/工具条；输入 `https://example.com` 实际加载（OOPIF attached `frames:1`）；切走再回来页面仍保留；
  - 关闭 active 浏览器：选中终端邻居，zsh prompt 仍显示；
  - 在插件上下文 `+` 添加全局面板「自动化任务」子标签：逻辑左高亮仍为 **插件**（通过 `data-dsh-tabw-logical-root/inactive` 标记 + CSS 覆盖），自动化任务不抢高亮；
  - 整页刷新：无 `.dsh-tabw-tab` ghost；新键为 `{"schema":1,"lastContext":"panel:plugins","contexts":{}}`，旧键不存在；
  - 重建后的 **portaled picker** 在真实 Chromium 的 Plugins 条 `+` 上实测可见、可点（截图：菜单直接挂在 body，位置在 + 下方）。
- **真实 DSH Desktop 非空会话实机确认（2026-12-21 第二轮）**：在用户刷新后的 DSH Desktop 0.3.0-rc.4（主进程 pid 61013 / window 7173，`dsh-app://app/`）真实非空会话中，原生 header 在 PTC 模式后渲染 `+`（AXPopUpButton「新建标签页」，global bounds `[2470,149,25,24]`）。CUA 后台点击后立即出现 `AXMenu "添加到当前上下文"`（global bounds `[2470,177,281,440]`），含新建终端/选择 Shell/新建浏览器与全局面板项；截图可见菜单延伸到 76px header 之外，未被裁剪。同次 AX 中次级导航为 轨迹/上下文/编队/统计 + 更多会话视图，没有「对话」。详见 [IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md) §4.2。Desktop profile 的 `package.json` 确认 `dsh-tab-workspace` 链接到本工作树且已启用；未直接读 Electron renderer DOM，portal 结论依据工作树 client.js 哈希、`createPortal` 实现、jsdom 断言及可见溢出。
- **回归测试**：`tests/view.test.mjs` 的 portal 回归测试断言从原生会话 header `+` 打开的 Picker 的 `parentElement === document.body`、`position: fixed`、首项聚焦、点选可添加；另一条新测试断言按 `+` rect 的 fixed 定位、贴近右/下边缘的夹取、resize/scroll 重新定位、外部 pointerdown 关闭与 Esc 焦点恢复。根因：DSH `ConversationRoot.module.css` `.titleCluster { overflow: clip; mask-image: linear-gradient(...) }`；旧菜单是 header actions 内部 absolute 被裁切。

## 4. 明确未做 / 下一步优先事项

1. **已确认（2026-12-21 第二轮）：刷新后真实 DSH Desktop 非空会话的原生 header `+` 能打开 portaled picker。** 在用户刷新后的真实窗口用 CUA 后台点击验证：菜单可见且延伸到 header 之外（见 §3 与 IMPLEMENTATION-NOTES §4.2）；不需要新的源码修复。此前根因（`.titleCluster` 的 `overflow: clip` + `mask-image` 裁切 absolute 菜单）已由 `createPortal` 到 `document.body` + `position: fixed` 修复并保留回归测试。
2. **下一步优先：真实非空会话里的完整 Picker→子标签链路仍未实机复测。** 待确认：不重建 `client.js` 时菜单保持打开；点选「新建终端/新建浏览器/全局面板」；子标签 chips 出现与点击；点根回 Chat 并恢复 Chat 视图；关闭子标签/切走再切回恢复；真实会话内 Esc、外部点击、键盘导航；Desktop 内原生终端/浏览器保活。**本轮环境限制**：确认菜单打开后，Harness 的自动审核对所有非 `run_code` 工具持续返回 `PI_AI_ERROR: Provider finish_reason: content_filter`（新用户回合后仍如此），无法继续 CUA 实机操作；本地回归测试与文档更新改用 `run_code` 直接读写文件/子进程跑测试完成。另：首次确认打开后跑过一次 `npm run verify`（重建产物字节不变），之后读窗口时菜单已关闭；原因未定（重新构建触发插件重载、用户点击或重渲染均有可能），下一轮应在不重建的情况下复测保持性。
3. **其他未做的实机路径**：Shell 子菜单真实选择、键盘/焦点、右键菜单、拖拽重排（逻辑已有 jsdom 测试）；VoiceOver；DSH Desktop 的其余路径（菜单点选、chips、原生终端/浏览器）；性能/内存预算；下一 DSH 版本 + 原地升级矩阵。
4. **升级韧性按 [IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md) 的偏差清单仍未完全达到 SPEC**：没有独立 `src/host/` 严格 HostPort；`native-tabs.js` 仍用私有 `_scopes` / `_host().storeOf` fallback；头部/侧栏依赖 DOM/CSS 细节；安全模式/逐项异常注入未全；尚未验证其他 DSH 版本。不要对外宣称“已完全升级无忧”。
5. **可选已知异常残留**：上一轮 CUA 浏览器测试留下一个 driver-owned Chrome 进程 pid **78050**（user-data-dir 是 `/Users/fanfan/Library/Application Support/CuaDriver/BrowserProfiles/isolated-43...`），`end_session` 已 detach，`cua-driver__kill_app` 曾因“standard mode may terminate only a process proven launched by this Cua runtime”拒绝；不要用脚本绕过 kill 权限。它属于测试残留，与插件代码无关；可等 Cua runtime 空闲回收或让用户处理。此前真实 DSH 测试 server/terminal 已停止并清理。

## 5. 常用命令 / 环境

```sh
cd /Volumes/ORICO/dsh/tab-workspace
npm run verify                       # build + node --test + scripts/check.mjs，预期 54/54
/Users/fanfan/.local/bin/dsh --profile native-check --no-open --host 127.0.0.1 --port 0
# 隔离 DSH_HOME（临时）：/tmp/tabw-native-actions
# profile native-check 的 node_modules/dsh-tab-workspace 是 link 到本工作树的本地 link
```

- 测试用 Node：当前默认 22.22.1；Node24 在 `$HOME/.nvm/versions/node/v24.23.0/bin`；Node20 通过 `PATH="$HOME/.nvm/versions/node/v22.22.1/bin:$PATH" npm_config_cache=/tmp/tabw-npm-cache npm exec --yes --package=node@20.20.2 -- node --test --test-timeout=10000`。
- 本卷（ORICO）上通过 Node `fs.writeFile` 修改 `tests/*.mjs` 会生成 macOS AppleDouble 旁文件 `tests/._*.mjs`；Node 20 的 `node --test` 会把 `tests/._view.test.mjs` 当测试文件跑，导致 55 项中 1 项假失败（54 个真实测试全过）。本轮已删除自己生成的 `tests/._view.test.mjs`；以后编辑测试后先检查/删除 `tests/._*.mjs` 再跑 Node 20。
- DSH 安装版本 `0.3.0-rc.4`；客户端源码可从 `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/` 通过 Electron 的 Node 运行 `ELECTRON_RUN_AS_NODE=1` 读取（普通 fs 读 asar 路径不行；之前已用 `fs.readFileSync` 经 Electron 读）。已确认关键源码：`dsh-client-ui-conversation/src/client/skeleton/ConversationSession.tsx`（header actions slot）、`ConversationRoot.module.css`（titleCluster overflow clip/mask）、`dsh-client-ui-react/src/client/react-dom.ts`（module table 提供 `react-dom`）。
- 真实 DSH header action slot 契约：`conversation.session.header.actions`（list, scope session, 位于标题后/PTC 后）。我们的 order 100。session blank（hero）时 DSH 不渲染 header。

## 6. 新会话第一句建议（可直接复制）

> 继续 `/Volumes/ORICO/dsh/tab-workspace` 的 DSH Tab Workspace v0.4 本地候选实现。先读 `docs/v0.4/HANDOFF.md` 和 `docs/v0.4/IMPLEMENTATION-NOTES.md`。严格遵守：未经我明确命令绝不 git commit/push/发版。原生会话头部 `+` 已在真实 DSH Desktop 非空会话确认能打开 portaled picker（见 IMPLEMENTATION-NOTES §4.2）；继续在真实非空会话验证从 Picker 点选菜单项、子标签 chips、点根回 Chat、关闭与切上下文恢复、键盘/Esc/外部点击；如发现问题用真实非空会话复现定位修复，补测试，说明未测边界，改动只留本地。
