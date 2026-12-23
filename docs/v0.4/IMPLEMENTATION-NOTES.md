# Implementation notes — v0.4 development candidate (2026-12-21/23)

| 项目 | 内容 |
|---|---|
| 状态 | **源码/文档/原型已提交到当前分支；2026-12-23 已合并原 `dsh-agent-handoff`；未发布 npm** |
| 基线 | 规划基线 `main` `8f92f3c`；2026-12-22 提交 v0.4 实现与文档；2026-12-23 合并交接实现。 |
| 环境 | 当前安装的 DSH `0.3.0-rc.4`；源候选版本已 bump 到 `0.4.0`，npm `latest` 仍为已发布的 `0.3.0` |
| 自动化 | `npm run verify` 通过：**74/74**（原 54 + 迁移的 18 项交接测试 + 2 项合并后 UI 集成测试）；本轮在 Node 22.22.1 重跑通过；构建产物约 114.7 KB；此前 54 项曾在 Node 20.20.2 / 22.22.1 / 24.23.0 通过 |

## 1. 实际实现范围

- **上下文模型（`src/state.js`）**：每个 `panel:<panelId>` / `conversation:<sessionId>` 拥有独立 `children` 与 `active`；根标签隐式且固定在首位；左右上下文切换恢复上次活动项；同上下文左侧再点击回到根。关闭活动子标签按右邻→左邻→根；关闭其他/右侧、上下文内重排、仅面板子标签进入的 per-context 重开栈（最多 25）。容量：每上下文 12 子标签、持久化最多 64 上下文、全窗口最多 6 个 live 原生标签；达到上限拒绝新增且不淘汰已有。
- **独立 schema 1 存储**：新键 `dsh.tabworkspace.contexts.v1`；只保存 panel 子标签 id/kind/panelId + active + lastContext。原生终端/浏览器不落盘、active 为原生时保存 `base`。旧键 `dsh.tabworkspace.v1` 不读不写，不自动导入。损坏/未来 schema/无效字段安全回退。
- **上下文控制器（`src/controller.js`）**：左侧导航捕获（session 行的 `data-row-key="session:"`；全局面板按钮通过当前目录 label 匹配）；`uiWorkspace.openSession` 切换会话；`ctx.layout.selectPanel` 展示面板/子标签；内部 `applyingHost`/pendingLeft 防回声；外部非左侧 host 变化按目标归类；宽限期后裁剪已消失的 panel 子标签；启动恢复上次活动 panel 子标签；订阅 `sessions.list`、`uiSession.sessionStatus` 维持 running 指示。
- **`+` 与原生内容**：`+` 菜单按当前上下文分组：当前上下文的重开 → 新建内容（终端+Shell、浏览器，按 DSH guide/快捷键/可用性）→ 当前可用全局面板（排除当前根；已开子标签只激活不重复）。`openNativeAction` 为当前上下文创建 live-only 子标签，复用 DSH `sidebar.right.pane.tab` 的 body/inject/controller，终端走 `webTerminals.view/close/selectShell/launchShells`，浏览器走 DSH body `inject`。
- **原生保活不替换宿主方法**：移除 `webTerminals.retainTabs` 的 wrapper 赋值；改为订阅 `sidebarRight.openTabs`，立即并 microtask 重新提交「侧栏 terminal tabs ∪ 本插件 terminal tabs」的 union。DSH 内置 terminal 插件仍可工作，宿主方法保持原引用（本轮隔离 DSH Web 实测：切走再切回插件后终端仍在且显示 prompt）。
- **视图（`src/view.js`、`src/styles.css`、`src/i18n.js`）**：面板上下文/非根视图时在中央顶部渲染插件 strip（根标签钉定 + 子标签 + `+`），同时通过 `data-dsh-tabw-center` 预留 36px；会话根视图不显示 overlay，改由 **官方 `conversation.session.header.actions` slot** 注册 `+` 与已有子标签 chips，因此保持 DSH 原生标题/PTC/右侧工具及次级导航。用插件前缀 CSS 隐藏原生 view tab 行首个固定 `chat` 项，因为上下文标题已代表对话；其余 view tabs 保留。点击插件根标签回会话根时会尝试点击该原生隐藏 view tab 以恢复 Chat 视图。
- **逻辑左侧高亮**：DSH 原生高亮跟随 `layout.activePanelId`；当在上下文 A 用 `+` 显示另一个全局面板 B 的子标签时，用插件前缀 `data-dsh-tabw-logical-root/inactive` 标记侧栏面板按钮父级并设置/移除 `aria-current`，CSS 保持 A 的逻辑高亮而不是 B。停止时清除这些标记。**这是对宿主侧栏有限 DOM 标记的直接适配，记录为兼容性债务。**
- **入口（`src/index.js`）**：注册一个 `shell.overlay` 入口与一个 `conversation.session.header.actions` 入口（order 100），共享同一 runtime。所有订阅/计时器/原生槽位在 `ctx.effect`/`runtime.stop` 中清理。

## 2. 与规划文档的偏差 / 尚未做到的理想目标

1. **未完成独立 `src/host/` 目录重构**：保护/探测逻辑仍分布在 controller/native-tabs，尚非计划中的严格 HostPort 分层；私有字段仍出现在 `native-tabs.js`（浏览器 store `_scopes` → `_host().storeOf` 的优先路径，失败时 local live store）。现有私有接口风险 R-01/R-04 仍存在。
2. **已修复：原生会话头部点击 `+` 无可见菜单。** 用户 2026-12-21 反馈后定位：DSH `.titleCluster` 为 `overflow: clip` + `mask-image`，最初的 Picker 以 absolute 渲染在 header actions 内，被裁剪/遮罩导致点 `+` 看似无反应（jsdom 不计算布局裁剪，旧测试未捕获）。现在 Picker 通过 `react-dom` 的 `createPortal` 渲染到 `document.body`，用 `position: fixed` 按 `+` 按钮 rect 定位并订阅 resize/scroll 重算；`scripts/build.mjs` external 和 `package.json dsh.client.external` 加入 `react-dom`。已新增回归测试断言 header `+` 打开的 Picker 直接挂在 body 上、不继承 titleCluster 的裁切；并在真实 DSH Web Chromium 验证了插件条 `+` 的 portaled picker 可见可用。2026-12-21 第二轮又在用户刷新后的真实 DSH Desktop 0.3.0-rc.4 **非空会话**里实测：原生 header `+` 点击后打开同一 portaled picker，菜单可见并延伸到 76px header 之外（证据与未测范围见 §4.2）。另补一条回归测试覆盖 Picker 按 `+` rect 的 fixed 定位、贴近右/下边缘的夹取、resize/scroll 重新定位、外部 pointerdown 关闭与 Esc 焦点恢复。
3. **原生会话头部 UI 的其他细节依赖 DSH DOM**：隐藏第一项 `对话` 用 CSS（依赖 DSH 固定 view id 排序与 `[data-conversation-tabs]`）；从根返回 Chat 用对第一项的一次程序化 click。面版子标签的逻辑左高亮依赖侧栏按钮 aria-label/DOM。这些都是预 1.0 兼容性债务，DSH 升级必须回归；未知形态下可能只丢外观/高亮，不应当崩溃（多数路径有防护，但非全部经过真实升级矩阵证明）。
4. **安全模式尚非严格的完整契约**：`apply` 有外层 try/catch 与组件错误边界；缺少核心服务时的逐项探测/所有异常回滚未按 SPEC C2 完整实现和测试。当前核心生命周期仍依赖原有 inject 服务；如果其中服务整体缺失，Cordis 可能不启动插件（不影响 DSH 原生）。不得把这个候选称为“升级无忧已完成”。
5. **完整升级矩阵未跑**：仅验证 DSH `0.3.0-rc.4` 的本地 Web Chromium（隔离 profile 的插件条/原生标签）与 macOS DSH Desktop（真实非空会话的 header `+` 打开 Picker）；Desktop 上的菜单项点选/chips/原生终端浏览器仍未实机覆盖。未在下一 DSH 版本/预发布、其他 OS 上验证，也未做真实原地 DSH 升级演练。R-10、T-UPG 大部分仍未执行。
6. **实时覆盖仍是部分的**：隔离 Web Chromium 的 disposable profile 没有模型凭据，只有空白会话（hero），DSH 对空白会话不渲染 `conversation.session.header`（`hideChrome`）。2026-12-21 第二轮已在用户刷新后的真实 DSH Desktop 0.3.0-rc.4 非空会话里确认 header `+` 能打开 portaled picker，且 AX 中次级导航仅见 轨迹/上下文/编队/统计（「对话」被隐藏）；但真实会话里**点选菜单项→出现子标签 chips→点根回 Chat→关闭/切上下文恢复**的整条链路仍未实机重放，由 15 个 jsdom/React 视图测试 + 源码核对官方 slot 契约覆盖。
7. **部分交互仅由 jsdom 自动化覆盖**：Shell 子菜单选择/失败重试、键盘/焦点、右键菜单、拖拽重排的**真实鼠标**路径未在本次实时 Chromium 操作中完全重放；逻辑已有测试，仍需真实交互回归。VoiceOver、原生 Desktop 的其余路径（菜单点选、chips、原生终端/浏览器）、性能/内存预算未测。
8. **已修复版本标识（2026-12-23）**：源 `package.json`/`package-lock.json` 已升为 `0.4.0`（候选，未发布）；npm `latest` 仍为 `0.3.0`，CHANGELOG 继续位于 Unreleased。发布是独立步骤，提交/升版不等于发布。

## 3. 自动化证据（2026-12-21 初始基线 + 2026-12-23 合并交接）

| 套件 | 数量 | 覆盖 |
|---|---:|---|
| `tests/state.test.mjs` | 13 | 上下文键、切换恢复、去重、关闭/重开/重排、容量、独立存储、损坏/未来 schema、随机序列不变式 |
| `tests/controller.test.mjs` | 20 | 左侧切换、+ 归属/同名边界、会话隔离、关闭邻居、重开、reorder、独立持久化旧键不变、裁剪、外部事件、native live-only/Shell/启动清理、running、原生 6 上限 |
| `tests/view.test.mjs` | 17 | 原 15 项：真实构建 bundle + React 18/jsdom 的 header slot、`+` portal/定位/焦点、DOM 上下文切换、tabs、native 生命周期、running 等；新增 2 项合并后交接 UI 集成：入口→弹窗→最新状态/完整记录选择→开始会话→模型选择/prompt/title-refresh 请求→关闭 |
| `tests/bundle.test.mjs` | 2 | 公开模块工厂、注入列表、overlay + header actions/utilities 三入口注册、共享 runtime，含交接 slot 与 locale |
| `tests/layout.test.mjs` | 4 | 保留的纯布局定位 helper |
| `tests/handoff-logic.test.mjs`、`tests/handoff-icon.test.mjs`、`tests/handoff-host.test.mjs` | 18 | 最新状态/完整记录提示、模型选择辅助、标题摘要重试、图标几何与触发态、宿主 title-refresh 路由鉴权 |
| **`npm run verify`** | **74/74** | 2026-12-23 Node 22.22.1：build + 74 tests + `scripts/check.mjs` 全通过；原 54 项测试曾于 2026-12-21 在 Node 24.23.0 / 20.20.2 通过 |

`client.js` 由 `npm run build` 重新生成（最终 build 大小以 verify 输出为准；合并后约为 114.7 KB；2026-12-21 初始上下文标签版本为 74,375 bytes）。

## 4. 真实 DSH 实机记录（本地候选）

### 4.1 隔离 DSH Web（Chromium）记录

环境：DSH **0.3.0-rc.4**，macOS DSH Web，临时 `DSH_HOME=/tmp/tabw-native-actions`，profile `native-check`（本地 link 到本工作树，启用内置 Browser），driver-owned Chromium 1200×1006，独立临时浏览器 profile。未使用用户的 DSH profile。

已实际观察并通过：

1. 空白会话 hero 上不出现多余插件条；点击左侧 **插件** 后，中央顶部出现 `插件` 根标签 + `+` 条，中央面板内容被正确下移（实测 bar `x=280,y=0,w=920,h=36`，center `padding-top:36px`）。
2. 打开 `+` 菜单：真实 DOM 文案为「添加到当前上下文 / 创建终端、浏览器，或添加面板到当前上下文 / 新建内容 / 新建终端 / 新建浏览器 / 自动化任务」；当前根面板「插件」不在列表，已开项不会重复。有效快捷键提示来自 DSH。
3. `+ → 新建终端`：顶部条变为 `插件`、`终端×`、`+`，终端 active；中央真实终端显示 zsh prompt 并获得焦点。切左侧 **自动化任务** 后该条只有 `自动化任务 +`，终端不再可见；切回 **插件** 后 `终端` 子标签回来且真实终端 prompt 仍活着（无 retainTabs 包装）。
4. `+ → 新建浏览器`：生成第三个子标签 `浏览器` active，中央显示 DSH 原生地址栏/工具条；输入并前往 `https://example.com` 后实际加载页面（OOPIF `frames:1, attached`，地址栏更新 `https://example.com/`）。切到自动化任务再切回插件后，浏览器页面仍保留且 OOPIF 仍在。
5. 关闭 active 浏览器子标签：选中邻居 `终端`，原生终端 prompt 仍显示；无幽灵注册异常。
6. 在插件上下文用 `+` 添加全局 **自动化任务** 子标签：修复后左侧高亮仍在 **插件**、自动化任务保持非高亮；中央条显示 `插件` root + `自动化任务×` active，且自动化任务页面正常显示。
7. 整页刷新：`.dsh-tabw-bar`/`.dsh-tabw-tab` 数量为 0，无 ghost native 标签；localStorage 新键为 `{"schema":1,"lastContext":"panel:plugins","contexts":{}}`，旧键 `dsh.tabworkspace.v1` 为 null（未写入）。

### 4.2 真实 DSH Desktop 非空会话实机确认（2026-12-21 第二轮）

环境：macOS DSH Desktop **0.3.0-rc.4**（主进程 pid 61013，窗口 7173，`dsh-app://app/`），用户已刷新；窗口显示的是本插件的 header `+` 与 Picker 文案。`~/.dsh/profiles/desktop/package.json` 确认 `dsh-tab-workspace` 为 `link:/Volumes/ORICO/dsh/tab-workspace` 且已启用；工作树 `client.js` 为 74,375 bytes、sha256 `c5013839571c197165320316fd9d6d28172b2e6c7528d08a86e09470437bbe70`（未直接读取 Electron renderer 已加载脚本的字节）。会话为真实非空会话；未修改用户 profile、未发送消息、未提交任何东西。仅用 CUA 对窗口做了一次后台点击并读取 AX/截图。

1. 原生会话 header 在 PTC 模式后渲染了我们的 header action group：AX 中 `AXPopUpButton description="新建标签页"` 全局 bounds `[2470,149,25,24]`（窗口原点 `[1851,136]`，即窗口内约 `x=619,y=13`）；header 内同时存在原生标题、PTC 模式、会话面板/更多操作，以及次级导航 **轨迹 / 上下文 / 编队 / 统计 + 更多会话视图**——AX 中没有「对话」标签（被插件 CSS 隐藏；输入框 placeholder 里的「对话」文字不算）。
2. 通过 CUA 后台点击该 `+` 后，AX 立即出现 `AXMenu description="添加到当前上下文"`，全局 bounds `[2470,177,281,440]`；包含标题「添加到当前上下文」、提示「创建终端、浏览器，或添加面板到当前上下文」、「新建内容 / 新建终端 / 选择 Shell / 新建浏览器」，以及全局面板项（插件、插件市场、Substack、X、Figma、GitHub、Google、ProcessOn、WeKnora…）。截图显示菜单完整可见、覆盖在会话内容之上，从 y=177 延伸到 y=617，远超出 76px 高的 header（即不被 `.titleCluster` 裁切/遮罩）。结合当前 `client.js` 的 `createPortal` 实现与 jsdom 断言（`parentElement === document.body`、`position: fixed`），判定为 portaled picker 已在真实非空会话中打开。**未直接读取真实 Electron renderer 的 DOM** 去断言 `parentElement`；证据为 AX/截图 + 构建产物哈希 + 回归测试。
3. 未在真实会话实机覆盖（本轮环境限制）：从 Picker **点选菜单项**、子标签 chips 的出现/点击、点根标签回 Chat、关闭子标签、切走上下文再切回恢复、真实会话内 Esc/外部点击/键盘导航、Desktop 内原生终端/浏览器创建与保活。原因：确认菜单打开后，Harness 的自动审核对所有非 `run_code` 工具（`cua`/`bash`/`read`/`timeline_tasks` 等）持续返回 `PI_AI_ERROR: Provider finish_reason: content_filter`，新用户回合后仍未恢复，因此没有继续 CUA 输入。请勿把这些记为已通过。
4. 待复测：首次打开菜单确认后，我在验证期间跑过一次 `npm run verify`（重新构建，`client.js` 字节/哈希不变）；之后再读窗口时菜单已关闭。尚不能确定是重新构建触发插件重载、用户点击、还是重渲染导致。下一轮请在**不重建 client.js** 的情况下复测：打开后等待数秒仍保持、点选菜单项、chips 与回根链路。

**未在实时 DSH 覆盖**：真实非空会话内的 Picker 菜单项点选、子标签 chips、点根回 Chat、关闭/切上下文恢复（header `+` 打开 portaled picker 已于第二轮在真实 DSH Desktop 非空会话确认，见上）；Desktop 内原生终端/浏览器与 Shell 子菜单实机选择；VoiceOver、下一 DSH 版本、原地升级、drag/reorder 真实指针；其他 OS/浏览器。不要把这些写成已通过。

## 5. 同步更新的文档

- `docs/v0.4/README.md` 状态改为本地候选并链接本文件。
- `CHANGELOG.md` Unreleased 重新按上下文模型记录（不升版本）。
- `docs/VERIFICATION.md` / `docs/COMPATIBILITY.md` 加本地候选状态与已跑/未跑边界。
- 旧 PRD/SPEC/ARCH 顶部保留指向 v0.4 规划的提示；它们仍是 0.3.0 已发布行为基线。
- npm 包版本、`engines.dsh`、发布流程未改动；本工作树不构成发布。
- 2026-12-22：v0.4 PRD/SPEC/README 状态同步为「已实现为开发候选、未发布」，并在根目录 README（中英）与 v0.4 文档索引加入产品原型快照：
  [`docs/assets/context-scoped-tabs-overview.png`](../assets/context-scoped-tabs-overview.png)、
  [`docs/assets/context-scoped-tabs-interaction-states.png`](../assets/context-scoped-tabs-interaction-states.png)。
- 2026-12-22（第二轮）：根目录 README、PRD §13 与 SPEC §11 改用 Figma「07 · 原型 · 交给其他智能体」v0.1 的五张真实帧：
  [`handoff-07a-entry.png`](../assets/handoff-07a-entry.png)、[`handoff-07b-default.png`](../assets/handoff-07b-default.png)、[`handoff-07c-agent-picker.png`](../assets/handoff-07c-agent-picker.png)、[`handoff-07d-context-options.png`](../assets/handoff-07d-context-options.png)、[`handoff-07e-new-session.png`](../assets/handoff-07e-new-session.png)。

原型范围与边界：Figma 页 07 是 07A 当前会话入口 → 07B 默认弹窗 → 07C 选择智能体/推理强度/Fast → 07D 上下文（最新状态/完整记录）→ 07E 确认后当前工作区新增独立智能体会话（原会话不变）。这些图仍是原始概念（最终无框入口图标按 Figma 08 v0.2，Fast 与终端打开方式未实现）。旧的自绘 `blue-handoff-prototype.png` 与更早的曜石黑金图标快照均已移除。

## 6. 2026-12-23 — 合并 agent-handoff

- **来源：** 将本机独立插件目录 `agent-handoff`（`dsh-agent-handoff@0.1.0`，非 git 仓库）的代码合并进本仓库。客户端源码在 `src/handoff/`；宿主标题刷新入口替换了原先空的顶层 `index.js`；`src/index.js` 现在同时组合标签 workspace 与交接 UI。原独立 bundle 已从 desktop profile 的依赖和 bundles 中移除（`plugin_manager remove_bundle dsh-agent-handoff`），旧目录仅作为本机备份保留。
- **新增/调整：** 迁移 `src/handoff/{client.jsx,handoff.js,logic.js,i18n.js,icon.js,styles.css}` 与 18 项测试为 `tests/handoff-*.test.mjs`；build 配方增加 JSX transform。host/client 路由改名为 `/api/dsh-tab-workspace/handoff-title-refresh` 与 `x-dsh-tab-workspace-action`，locale/slot 名改为 `tabWorkspaceHandoff` / `tab-workspace-handoff-action`；slot 为 `conversation.session.header.utilities`。
- **测试：** `npm run verify` 通过 **74/74**（原 54 + 交接 18 + 新增 2 项 UI 集成），`client.js` 约 114.7 KB。2026-12-23 在运行中的 DSH Desktop 0.3.0-rc.4 热加载合并 bundle，确认只存在一个交接按钮、弹窗显示真实模型/推理强度与上下文选项，Esc 可关闭。
- **合并后实机端到端：** 同日在隔离 DSH Web 0.3.0-rc.4 Chromium（临时 DSH_HOME / `native-check` profile、local link、driver-owned browser）创建只回复约定短语的源会话；用合并 bundle 分别走「最新状态」与「完整记录」并点击「开始会话」。两次都在同工作区创建并打开新会话，目标选择 `opencode-go/deepseek-v4.1-flash`；最新状态提示含最新用户指令/助手进展/工作区/记录路径，完整记录提示含 `<原会话完整记录>` 块；两个标题均由 fallback 转为 provider 摘要（并出现第二次 title request），原会话未改且仍在侧栏。临时 DSH home、凭据副本、服务与浏览器检查后已清除。详见 [VERIFICATION.md](../VERIFICATION.md)。
- **保留的原型差异：** `Fast` 开关与「打开方式：终端」未实现（只开聊天新会话）；最终入口是无框 16×16 v0.2 箭头，不是 07 蓝色圆底样式。细节、数据来源与先前实机记录见 [AGENT-HANDOFF.md](../AGENT-HANDOFF.md)、[PRD §13.5](PRD.md) 与 [SPEC §11.6](SPEC.md)。
