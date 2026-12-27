<p align="right">🌐 <a href="./README.md">English</a> · <strong>简体中文</strong></p>

# DSH 多标签工作区

[![CI](https://github.com/yuyang-lion/dsh-tab-workspace/actions/workflows/ci.yml/badge.svg)](https://github.com/yuyang-lion/dsh-tab-workspace/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**为 DeepSeek Harness（DSH）提供按上下文分组的标签工作区与智能体交接。**

![DSH 标签栏](assets/tab-bar.png)

DSH 原先一次只在主内容区显示一个全局面板。本插件在主内容区顶部加一条 36px 的标签栏：点击左侧多个全局菜单，每个菜单都会成为一个标签，可随时切回、关闭，也可以通过 **+** 选择新建。

> **v0.5.2 已发布（2026-12-27）：** 仅文档维护版本，运行时产品代码与 v0.5.1 相同。已发布到 npm（`dsh-tab-workspace@0.5.2`，当前 `latest`）与 GitHub Release `v0.5.2`；发布后的 DSH 0.3/0.4 实机验证记录见[更新日志](CHANGELOG.md)。
>
> **v0.5.1 功能版本（2026-12-25）：** 实现了 Figma 09 的**工作台总览**（跨上下文的只读临时导航层：分组、类型筛选、搜索、运行中提示、实时快照与键盘跳转）与**接力回传**（接手会话的持久来源条、可编辑摘要与附带项、确认后向原会话追加带来源的摘要卡片；送达不自动启动原智能体，只有点击「让原智能体继续」才发起 follow-up）。v0.4 的上下文标签和交接流程仍包含在此候选线中。已发布到 npm（`dsh-tab-workspace@0.5.1`）与 GitHub Release `v0.5.1`；DSH 版本范围为 `^0.3.0-rc.4 || ^0.4.0-alpha.1`，R1 总览跟随 DSH 深色主题。0.5.1 通过可选的双键 sessionStatus 注入恢复旧版 DSH 激活兼容。范围、证据与待确认问题见 [v0.5 说明](docs/v0.5/OVERVIEW-AND-RELAY.md)。

## 当前状态

- **v0.3.0 公开预览版**（2026 年 12 月）：为「对话」标签增加运行中指示。
- **v0.5.2 已发布**（2026-12-27）：仅文档维护版本，运行时产品代码与 v0.5.1 相同；补充 DSH 0.3.0-rc.4 与 0.4.0-alpha.1 的发布后实机验证记录。已发布为 npm `dsh-tab-workspace@0.5.2`（`latest`）与 GitHub Release `v0.5.2`。
- **v0.5.1 已发布**（2026-12-25）：新增跨上下文总览与接力回传（09A–09E），通过可选双键 sessionStatus 注入恢复 DSH 0.3.0-rc.4 与 0.4.0-alpha.1 双版本激活，R1 总览新增深色主题。并包含 v0.4 上下文标签、合并且带标题重试的交接流程。**104/104** 自动化测试、`npm run verify` 通过；隔离 DSH Web 0.4.0-alpha.1 实机验证了总览、深色主题与完整回传链路（最新状态 → 仅保留 → 继续）；剩余缺口见 [v0.5 说明](docs/v0.5/OVERVIEW-AND-RELAY.md)。已发布为 npm `dsh-tab-workspace@0.5.1` 与 GitHub Release `v0.5.1`。
- **v0.4.0 上下文标签与交接**（已并入 v0.5 候选线）：每个左侧菜单或会话拥有独立的标签栏；`+` 添加限定于当前上下文的终端、浏览器或面板子标签，会话头部新增原生 `+` 入口（通过 portal 显示）。原独立插件 **dsh-agent-handoff** 已并入本包：标题栏交接入口、模型/推理强度选择器、最新状态/完整记录与新建会话流程均已包含。原 v0.4 基线通过 74 项测试。
- 已在 macOS 桌面版 DSH **0.3.0-rc.4** 验证核心 0.1 基线；真实的 0.2 指针/持久化冒烟（拖拽、右键、重开、刷新）在 macOS 的 DSH Web 0.3.0-rc.4（Chromium）上针对 npm **0.2.1** 完成；**0.2.2** 通过自动化门禁及全新 profile 的按包名安装。**0.3.0** 通过自动化门禁（49 项测试），已作为 npm `latest` 发布并带 SLSA provenance，也在全新隔离的 DSH Web profile 中按精确版本安装并在 Chromium 中加载了标签栏。运行状态切换由构建后的真实 bundle 在 jsdom 中模拟 DSH 活动服务验证；真实进行中/完成回合的视觉冒烟及原生 Desktop 复验仍待完成。Windows、Linux 与其他浏览器尚未测试，见 [兼容性说明](docs/COMPATIBILITY.md)。
- 正式包 `dsh-tab-workspace` 已发布到 npm（当前 `latest`：0.5.2）；也可按下面的 GitHub 源码方式安装。
- 1.0 范围和路线图见 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 产品设计

产品设计稿已在 Figma 公开可查看。文件包含基础设计页（封面与总览、产品界面、交互与状态、组件与基础、交付与无障碍）以及后续提案页，包括 **05 · 提案 · + 新建终端与浏览器**、**06 · 提案 · 标签跟随左侧上下文** 和最新的交接设计 **07 · 原型 · 交给其他智能体**（v0.1，2026.12.21）。原快照之后的增量记录在 PRD 和 SPEC 中。

[![DSH 多标签工作区产品设计 — 封面与总览](assets/figma-design-overview.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=0-1)

[打开 Figma 产品设计稿](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=0-1) · [打开「交互与状态」页](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)

[打开经反馈修订的「+ 新建终端与浏览器」提案](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3) · [打开「交给其他智能体」原型页 07](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=22-640)

[![DSH 多标签工作区交互与状态设计稿](assets/figma-design-interaction-states.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)

### 工作台总览与接力回传（v0.5 / Figma 09）

在 `+` 子标签与交接的基础上，本候选加入两条独立主线：

- **工作台总览**：会话标题栏与全局面板标签栏的「工作台总览」入口、`Mod+Shift+K` 快捷键；按上下文分组展示终端/浏览器/面板子标签，支持全部/终端/浏览器/面板筛选、搜索、运行中提示、实时快照预览与 Enter 跳转。只读，不合并/迁移/改写标签归属。
- **接力回传**：接手会话的来源条与「回传结果」；可编辑摘要，附带「关键结果 / 文件与提交 / 完整对话记录」引用；确认后原会话追加带来源的回传卡片，并显式选择「仅保留」或「让原智能体继续」。送达不会自动启动原智能体。

[打开 Figma 09 提案页](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=66-30) · [实现说明与待确认问题](docs/v0.5/OVERVIEW-AND-RELAY.md)

仍待产品确认：回传送达后的默认动作（本版：等用户点击继续）、总览默认排序（本版：最近使用优先）、同一交接链多次回传（本版：每个 handoff 仅一次回传）。

### v0.4 上下文标签产品原型

最新产品原型把标签归属从一条全局标签栏改为**每个左侧上下文拥有自己的标签栏**：切换左侧菜单或会话时整组标签替换，切回时恢复该上下文的子标签与上次活动项。会话页保留 DSH 原生标题、PTC 控件和次级导航，只新增 `+` 操作。

[![上下文标签原型总览](docs/assets/context-scoped-tabs-overview.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)

[![上下文标签交互状态](docs/assets/context-scoped-tabs-interaction-states.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)

### 交给其他智能体

**交给其他智能体**现已并入这个 v0.4 开发候选包（来自原独立插件 `dsh-agent-handoff`）。DSH 原生会话标题栏最右侧有一个无框的蓝色 16×16 双箭头按钮；点击后打开弹窗，可从 DSH 实时模型目录选择可用智能体/模型，调整推理强度，选择「最新状态（推荐）」或「完整记录」，再点「开始会话」。插件在同一工作区创建新会话、切换模型与推理强度、把交接上下文作为首条消息发送并打开新页面，原会话不被修改。

新会话标题不会重命名为模型名，而是交给 DSH 的自动摘要标题服务；若首次摘要落到 fallback，宿主路由会重试摘要生成。数据来源、截图、测试与限制见 [交接功能完整说明](docs/AGENT-HANDOFF.md)。

![默认交接弹窗](docs/assets/handoff/handoff-dialog.webp)
![最新状态生成的新会话页面](docs/assets/handoff/latest-state-session.webp)

**实现范围与原 Figma 概念的差异：** 已按 07 的上下文流程实现，但最终入口采用 Figma 第 **08 页 · 交接图标精简** 的无框 v0.2 箭头。原型的 **Fast** 开关和**「打开方式：终端」**本版未实现，当前只以聊天新会话方式打开。下方 07 帧保留为流程与文案调整的产品概念稿。

#### 初始 Figma 方案（07A–07E）

- **07A · 入口** — 会话标题栏右侧新增蓝色圆形双箭头 icon；悬浮显示名称「交给其他智能体」。
- **07B · 默认弹窗** — 「交给其他智能体」弹窗注明来源会话，以及「只读交接当前工作区与最新进展 · 原会话保持不变」；包含目标智能体、上下文和打开方式，按钮为「取消 / 开始会话」。
- **07C · 智能体展开** — 可搜索所有智能体和模型；按提供方分组选择智能体（例如 DeepSeek V4.1 Flash 1214 或免费通道），设置推理强度，并可开启 Fast。
- **07D · 上下文展开** — 「最新状态（推荐）」只交接最近一条指令、上一个智能体的最新进展汇报、当前工作区状态，以及原会话记录的存放路径；「完整记录」让新智能体先把整个会话历史读一遍再开工。切换上下文不会改变原会话。
- **07E · 新会话** — 点击「开始会话」后，在当前工作区（示例为 `dsh-tab-workspace`）新增一个独立的智能体会话并打开它的新页面，原会话保持不变。新页面以「已接手」和交接上下文卡片开始。

<p align="center">
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-647"><img src="docs/assets/handoff-07a-entry.png" width="49%" alt="07A — 会话标题栏右侧的蓝色交接入口与悬浮名称"></a>
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-691"><img src="docs/assets/handoff-07b-default.png" width="49%" alt="07B — 交给其他智能体默认弹窗"></a>
  <br><sub><b>07A</b> 入口 icon &nbsp;·&nbsp; <b>07B</b> 默认弹窗</sub>
</p>

<p align="center">
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-760"><img src="docs/assets/handoff-07c-agent-picker.png" width="49%" alt="07C — 智能体选择器：模型、推理强度与 Fast 开关"></a>
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-854"><img src="docs/assets/handoff-07d-context-options.png" width="49%" alt="07D — 上下文选择器：最新状态与完整记录"></a>
  <br><sub><b>07C</b> 智能体展开 &nbsp;·&nbsp; <b>07D</b> 上下文展开</sub>
</p>

<p align="center">
  <a href="https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=26-945"><img src="docs/assets/handoff-07e-new-session.png" width="78%" alt="07E — 确认后打开独立的新智能体会话，显示已接手与交接上下文卡片"></a>
  <br><sub><b>07E</b> 确认后：新智能体、新页面，原会话保持不变</sub>
</p>

以上五张概念图直接导出自 Figma 的 07A–07E 原型帧，保存在 `docs/assets/`。产品理由、需求与验收规则见 [v0.4 PRD](docs/v0.4/PRD.md) 和 [v0.4 SPEC](docs/v0.4/SPEC.md)；实际实现差异记录在 PRD §13.5 与 SPEC §11.6。

v0.4 的上下文标签设计和交接实现见 [v0.4 PRD](docs/v0.4/PRD.md) 与 [v0.4 SPEC](docs/v0.4/SPEC.md)；早期已发布的 0.3.0 基线仍见 [当前 PRD](docs/PRD.md) 与 [当前 SPEC](docs/SPEC.md)。

## 功能

- **点击左侧菜单即开标签**：点击「插件」「GitHub」「WeKnora」等全局左侧菜单时，若该面板尚未打开则新增标签并激活；已打开则只切换，不重复创建。
- **切换与关闭**：点击标签切换；点标签上的 × 关闭。关闭当前标签后，优先切到右侧相邻标签，其次左侧，最后回到固定的「对话」标签。
- **固定的对话标签**：第一个标签始终是「对话」，跟随当前选中的会话，不可关闭。
- **运行中指示**：当前对话或其会话树中可到达的子智能体正在运行时，「对话」标签的图标会变为旋转的强调色圆环——即使对话在后台。完成或停止后立即消失；只有未读/失败提醒、或别的会话在后台运行，都不会触发。圆环尊重减弱动效设置，并通过 `aria-busy` 与本地化文本表达状态。其他全局面板没有 DSH 活动状态，不据此猜测旋转。
- **+ 新建标签菜单**：列出当前可用的左侧面板，保留原图标，并标注「已打开」。选择后新建或切换到该面板。
- **+ 新建终端 / 新建浏览器（v0.3.0 之后未发布）**：当 DSH 侧栏提供对应入口时，`+` 菜单在「重新打开」之后、全局面板之前显示「新建内容」组。快捷键取自 DSH 当前有效绑定；终端的小箭头打开 DSH 发现的 Shell 列表。选择任一项会在**顶部中间标签栏**新增带图标的「终端」或「浏览器」标签并立即激活，DSH 自己的终端/浏览器界面占据标签栏下方的中间内容区：终端可直接输入，浏览器保留完整工具栏与页面。每次点击都会新建一个独立的中间标签（没有「已打开」状态）。这些标签仅存在于当前运行：不写入标签栏持久化存储、不进入重新打开历史、刷新后不恢复；关闭时释放对应 DSH 资源。在全局面板标签中触发会追加并选中新标签，不会替换已有标签或切回「对话」。浏览器入口是否显示跟随 DSH（Web profile 默认关闭内置浏览器侧栏）。
- **拖拽排序**：把一个面板标签拖到另一个标签上，会显示前/后插入线；固定的「对话」始终在第一位，新顺序会保存。
- **标签右键菜单**：右键标签可关闭标签页、关闭其他标签页、关闭右侧标签页；有已关闭记录时还会出现「重新打开关闭的标签页」。只显示适用于该标签的操作。
- **重新打开关闭的标签页**：关闭后可从标签右键菜单或 **+** 菜单恢复；当前运行期间最多保存 25 个已关闭面板 id。
- **本机持久化**：打开的标签和上次激活的标签保存在本机，重启 DSH 后自动恢复仍可用项；已卸载插件的失效标签在启动宽限期后清理。
- **键盘支持**：聚焦标签时可用 ←/→、Home、End 切换，Delete/Backspace 关闭可关闭标签；+ 菜单与标签右键菜单都支持 ↑/↓/Home/End 和 Esc。
- **跟随 DSH 布局**：符合 DSH 主题；窗口缩放、侧栏与右侧栏变化时自动对齐；为 macOS 窗口左上角控件预留空间；尊重减弱动效设置。
- **交给其他智能体（v0.4 候选）**：会话标题栏里的蓝色无框双箭头会打开模型/推理强度/上下文弹窗。点击「开始会话」会在同一工作区创建新会话，发送生成的「最新状态」或「完整记录」交接提示并打开页面；原会话保持不变。新会话标题交给 DSH 的上下文摘要服务生成。
- **不发起外部网络请求、不埋点。**

## 安装

### 在 DSH 界面中安装

1. 打开 **插件 → 添加插件**。
2. 输入 `dsh-tab-workspace` 并安装，然后点击 **立即启用**。

也可以直接从 GitHub 源码安装：

```sh
dsh plugin --profile <profile> add github:yuyang-lion/dsh-tab-workspace
```

请使用 DSH 实际启动的 profile（DSH Desktop 通常是 `desktop`）。如果宿主没有热重载新 bundle，请重启 DSH 或重新组合 profile。

### 从本地源码安装

```sh
npm ci
npm run build
# 然后在 DSH profile 的插件管理器里添加该目录，或使用：
# dsh plugin --profile <profile> add <目录绝对路径>
```

安装后，主内容区顶部会出现标签栏；不会额外添加左侧菜单入口。

## 使用方式

- 点击 **GitHub**、**WeKnora**、**插件** 等任意左侧全局菜单：对应标签会出现在顶部。
- 用顶部标签切换面板。可关闭标签支持鼠标中键关闭，聚焦标签按钮时按 Delete 也能关闭。
- 点击 **+** 打开面板选择菜单；已打开的会标为「已打开」，点击即在已有标签间切换。
- 使用 **+ → 新建终端**（小箭头可选择 Shell）或 **+ → 新建浏览器**，直接在顶部中间标签栏添加原生「终端」或「浏览器」标签，真实界面在该标签下的中间内容区显示：终端可以输入命令，浏览器可在地址栏输入 URL。可像其他标签一样切换、拖拽排序、关闭；关闭会释放对应 DSH 资源。这类原生标签不参与刷新恢复或重新打开历史。仅 DSH 启用相应侧栏入口时显示浏览器项；在全局面板中触发时新标签追加到现有标签后，不切回「对话」。
- 打开的标签与上次激活标签在重启 DSH 后恢复；若某个面板不再注册，对应标签会被清理。
- 要把对话交给其他智能体，点击会话标题栏右侧的蓝色双箭头入口，选择目标模型和推理强度，选择「最新状态（推荐）」或「完整记录」，再点「开始会话」。新会话会在同一工作区打开，原会话保持不变。

## 工作原理

- 一个客户端插件包含两组界面：上下文标签（`src/controller.js`、`src/state.js`、`src/view.js`；`shell.overlay` + `conversation.session.header.actions`）和交接（`src/handoff/`；`conversation.session.header.utilities`），在 [src/index.js](src/index.js) 中组合并共享一份 `inject` 清单。
- 通过防御式调用读取 DSH 自身的 `ctx.layout.selectPanel()`、侧栏面板元数据、`ctx.modelDirectories.directoryFor(sessionId)` 与会话 API；不替换 DSH 布局，也不改动其他插件的主面板。标签栏在主内容列顶部预留 36px。
- 上下文布局保存在 `localStorage` 的 `dsh.tabworkspace.contexts.v1`；旧 v0.3 键 `dsh.tabworkspace.v1` 不读不写。标签标题与图标来自 `sidebar.panellist` 注册项。
- 交接只在用户点击「开始会话」后读取实时模型目录、DSH 会话 Markdown 导出与源会话事件窗口。`src/handoff/handoff.js` 创建新会话、切换模型与推理强度、发送生成的交接首条消息并打开页面。宿主伴随模块 [index.js](index.js) 提供需所有者鉴权的 `/api/dsh-tab-workspace/handoff-title-refresh` 路由；首次摘要退回 fallback 时，它会重试 DSH 自己的上下文摘要标题。
- 构建：[scripts/build.mjs](scripts/build.mjs) 用 esbuild 把 src/index.js（含 JSX 与 CSS）打包成 DSH 模块表格式的 [client.js](client.js)；React 与 react-dom 保持外部依赖。更多细节：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)、[docs/v0.4/IMPLEMENTATION-NOTES.md](docs/v0.4/IMPLEMENTATION-NOTES.md)、[docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md)。

## 兼容性

| 环境 | 状态 |
|---|---|
| macOS DSH 0.4.0-alpha.1（已支持） | 2026-12-25（0.5.1）更新：`engines.dsh: ^0.3.0-rc.4 || ^0.4.0-alpha.1`，104/104 自动化测试通过。在隔离的 0.4.0-alpha.1 Web profile 中，终端命令执行、切换上下文后终端保留、工作台总览，以及按需开启后的浏览器标签加载 example.com 均已通过；桌面宿主中对应插件条为 active，并可见侧栏、工作台总览与交接入口。2026-12-25 在隔离 Web 中走通真实回传全流程（最新状态 → 仅保留 → 继续）；完整记录模式的 0.4 实机、真实账号桌面嵌入页与桌面原生标签未重跑；详情见 [docs/VERIFICATION.md](docs/VERIFICATION.md)。 |
| macOS 桌面版 DSH 0.3.0-rc.4（历史） | 已验证 0.1 核心基线：左侧菜单开标签、切换、关闭、+ 选择、重启恢复；0.2.2 与 0.3.0 自动化门禁通过（这两个版本未在原生 Desktop 重新手测） |
| macOS DSH Web 0.3.0-rc.4（Chromium） | 已在 npm 0.2.1 验证：侧栏开标签、拖拽排序及刷新持久化、右键关闭、+ 重新打开；0.2.2 全新 profile 安装与界面加载通过；npm 0.3.0 在全新隔离 profile 中按精确版本安装（安装产物哈希与仓库构建一致），标签栏在 Chromium 中加载成功。运行状态切换用 jsdom 覆盖，尚未在真实进行中的回合里做视觉验收。未发布的当前工作树另做了 DSH Web 0.3.0-rc.4 Chromium 实测：在顶部中间标签栏 `+` → 新建终端会新增「终端」标签，在中间内容区显示可交互 zsh 并执行 `echo TABW_MAIN_OK` 成功；Shell 选单列出 zsh/bash，选择 bash 又新增一个中间「终端」标签并显示 bash 提示符，关闭同级后原终端仍可交互；`+` → 新建浏览器新增「浏览器」中间标签，原生工具栏位于中间区域，输入 https://example.com 成功加载；切组标签后原终端与已加载页面保持，关闭当前终端会选中相邻浏览器标签。刷新页面后仅恢复持久化标签（实测只剩「对话」，无幽灵标签）；右侧栏未打开 |
| Windows/Linux 桌面版；其他 DSH Web 浏览器与系统 | 尚未测试 |
| 其他 DSH 版本 | 未声明支持；当前 manifest 声明 `engines.dsh: ^0.3.0-rc.4 || ^0.4.0-alpha.1`。0.3.0-rc.4 通过旧版可选服务路径做单测覆盖，最近一次 0.3 实机验证是 0.5.1 之前的版本。 |

插件将状态服务改为可选注入，同时兼容 DSH 当前的 `uiSession:sessionStatus` 与旧版 `uiSession.sessionStatus`（也读取 `ctx.uiSession.sessionStatus`），因此 0.3.0-rc.4 与 0.4.0-alpha.1 都能激活；其他 DSH 客户端扩展点包括 `shell.overlay`、`ctx.slots`、`ctx.layout.panelInfo`、`ctx.layout.selectPanel`、`ctx.sessions.list`、`ctx.uiSession.sessionStatus`、`ctx.sidebarRight`、`ctx.sidebarRightTabs`、`ctx.shortcuts`、`ctx.uiWorkspace`、`ctx.modelDirectories`；终端 Shell 列表还读取可选的 `ctx.webTerminals`。交接还使用 DSH 的会话 Markdown 导出（`api/session.markdown`）与宿主服务（webServer、sessionTitle、sessions）。将来 DSH 若调整这些接口可能需要适配；升级前请按 [docs/VERIFICATION.md](docs/VERIFICATION.md) 做回归。

2026-12-23，合并后的 bundle 在当前 DSH Desktop 0.3.0-rc.4 会话中热加载：标题栏只出现一个交接按钮；弹窗可打开并显示实时模型/推理强度与上下文选项，Esc 可关闭。随后在隔离的 DSH Web 0.3.0-rc.4 Chromium 中用合并 bundle 分别实跑 **最新状态** 与 **完整记录** 交接：两次都创建并打开了同一工作区的新会话、选择 `opencode-go/deepseek-v4.1-flash`、发送预期交接提示，并在 fallback 后得到 provider 摘要标题；原会话保持不变。完整证据见 [docs/VERIFICATION.md](docs/VERIFICATION.md) 与 [docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md)。

## 数据与隐私

- 不发起外部网络请求，不做分析或遥测；交接/会话记录请求只走 DSH 同源路由。
- 标签相关功能不新增对消息内容的访问。只有在用户确认交接后才读取原会话记录，并把生成的交接提示发送给 DSH 的模型/会话服务；不复制凭据。
- 本地状态：v0.4 上下文布局保存在 DSH Web 源的 `localStorage['dsh.tabworkspace.contexts.v1']`（根/子标签 id、顺序和激活选择）。旧的 `dsh.tabworkspace.v1` 不读不写。清除新键即可重置 v0.4 布局。
- 运行圆环只读取 DSH 内存中的会话 `running` 事实及当前会话的子智能体目录；活动不落盘，也不为判断运行而读取消息正文。
- 新建终端 / 浏览器标签复用 DSH 自己的终端/浏览器渲染器与服务；每个实例注册一个有效的 main 面板，不增加网络请求或标签栏存储键。
- 图标来自已安装的 DSH 插件；每个图标都有错误边界保护。
- 安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 已知限制

- **交给其他智能体（v0.4 候选）**当前只打开聊天新会话：Figma 概念稿中的 Fast 开关与「打开方式：终端」未实现。目标列表来自 DSH 实时模型目录；会话记录路径来自 DSH 的 Markdown 导出路由，若路由不可用，弹窗会显示错误并保持原会话不变。
- **同一个全局面板只有一个标签**：DSH 的 keyed `main` 槽位是单实例，不支持重复打开同一面板。下方其余限制暂仍描述已发布的 v0.3 基线；v0.4 的布局模型见 v0.4 文档。
- **对话是单个固定标签**，跟随当前会话；不是每个会话一个标签的会话管理器。运行中指示只覆盖当前会话及其目录树中可到达的子智能体；不会推断任意第三方全局面板内部是否在忙。DSH 状态表可靠建立主会话的 running 基线；冷加载后若只有未保留的子智能体在跑，在 DSH 发出状态事件前可能暂不显示，因为 catalog/回退行不建立 Host running 状态。
- 切换仍走 DSH 原生主面板挂载：面板隐藏时是否保留内部状态由该面板决定，部分内置页面可能重新挂载；使用自管常驻层的访客类插件保持原行为。
- 暂无标签组、除固定「对话」外的额外固定标签或跨窗口拖拽。重新打开历史仅保存在当前运行内存中，最多 25 条。
- 同一 profile 的多个 DSH 窗口读取同一份持久化标签列表，窗口之间不做实时同步（后写生效）。
- **+** 选择菜单列出通过左侧栏注册的全局面板；若 DSH 侧栏提供对应入口，还列出原生新建终端 / 新建浏览器动作。它们会在顶部中间标签栏创建由真实 DSH main 面板承载的标签。它们刻意不持久化、刷新或重启后不恢复，每次点击都会新建一个。DSH Web 默认关闭内置浏览器侧栏。终端/浏览器组件复用 DSH 当前注册的侧栏 tab body；该未发布适配目前只在 DSH 0.3.0-rc.4 的隔离 Web Chromium 验证，尚未复测原生 Desktop。

## 开发

需要 Node.js 20 或更高版本。

```sh
npm ci
npm run build     # 把 src/ 打包成 client.js（该产物提交进仓库）
npm test          # node:test 状态/控制器/布局/bundle/handoff + React/jsdom UI 测试
npm run check     # 包与仓库就绪检查
npm run verify    # build + test + check
```

请编辑 [src/](src/)；[client.js](client.js) 是构建产物，不要手工修改。v0.5 候选当前通过 **102 项自动化测试**（包含 v0.4 上下文标签与交接，以及 v0.5 总览、ledger、回传路由与真实构建包 UI 测试），`npm run verify` 包含构建与仓库检查。细节见 [docs/v0.5/OVERVIEW-AND-RELAY.md](docs/v0.5/OVERVIEW-AND-RELAY.md) 与 [docs/AGENT-HANDOFF.md](docs/AGENT-HANDOFF.md)。

## 贡献、安全与许可证

- [贡献指南](CONTRIBUTING.md) · [安全策略](SECURITY.md) · [行为准则](CODE_OF_CONDUCT.md)
- [更新日志](CHANGELOG.md) · [产品需求文档 PRD](docs/PRD.md) · [功能与交互规范 SPEC](docs/SPEC.md) · [Figma 产品设计稿](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)
- [架构说明](docs/ARCHITECTURE.md) · [验证清单](docs/VERIFICATION.md) · [发布手册](docs/PUBLISHING.md)
- MIT © yuyang-lion
