<p align="right">🌐 <a href="./README.md">English</a> · <strong>简体中文</strong></p>

# DSH 多标签工作区

[![CI](https://github.com/yuyang-lion/dsh-tab-workspace/actions/workflows/ci.yml/badge.svg)](https://github.com/yuyang-lion/dsh-tab-workspace/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**为 DeepSeek Harness（DSH）的全局面板提供浏览器式多标签栏。**

![DSH 标签栏](assets/tab-bar.png)

DSH 原先一次只在主内容区显示一个全局面板。本插件在主内容区顶部加一条 36px 的标签栏：点击左侧多个全局菜单，每个菜单都会成为一个标签，可随时切回、关闭，也可以通过 **+** 选择新建。

> **v0.4.0 开发候选版（2026-12-22）：** 当前分支实现的是**按左侧上下文分组的标签**：每个左侧菜单或会话拥有自己的根标签与 `+` 子标签，并使用 DSH 原生会话头部 action slot。代码、文档与原型已提交到源码仓库，但**未发布到 npm**；npm **0.3.0** 仍是 `latest`，下文旧功能描述对应已发布的全局标签行为。范围、本地证据与未完成门槛见 [v0.4 实现记录](docs/v0.4/IMPLEMENTATION-NOTES.md)。

## 当前状态

- **v0.3.0 公开预览版**（2026 年 12 月）：为「对话」标签增加运行中指示。
- **v0.4.0 开发候选版**（2026 年 12 月）：每个左侧菜单或会话拥有独立的标签栏；`+` 添加限定于当前上下文的终端、浏览器或面板子标签，会话头部新增原生 `+` 入口（通过 portal 显示）。**54/54** 自动化测试通过。代码、文档与原型已提交到仓库，但 npm 包尚未升版或发布，部分 Desktop 与升级矩阵验证仍待完成。
- 已在 macOS 桌面版 DSH **0.3.0-rc.4** 验证核心 0.1 基线；真实的 0.2 指针/持久化冒烟（拖拽、右键、重开、刷新）在 macOS 的 DSH Web 0.3.0-rc.4（Chromium）上针对 npm **0.2.1** 完成；**0.2.2** 通过自动化门禁及全新 profile 的按包名安装。**0.3.0** 通过自动化门禁（49 项测试），已作为 npm `latest` 发布并带 SLSA provenance，也在全新隔离的 DSH Web profile 中按精确版本安装并在 Chromium 中加载了标签栏。运行状态切换由构建后的真实 bundle 在 jsdom 中模拟 DSH 活动服务验证；真实进行中/完成回合的视觉冒烟及原生 Desktop 复验仍待完成。Windows、Linux 与其他浏览器尚未测试，见 [兼容性说明](docs/COMPATIBILITY.md)。
- 正式包 `dsh-tab-workspace` 已发布到 npm（当前 `latest`：0.3.0）；也可按下面的 GitHub 源码方式安装。
- 1.0 范围和路线图见 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 产品设计

产品设计稿已在 Figma 公开可查看。文件包含六页：**封面与总览**、**产品界面**、**交互与状态**、**组件与基础**、**交付与无障碍**，以及按用户反馈修订后的提案页 **05 · 提案 · + 新建终端与浏览器**（原生标签落在中间标签栏）。原五页快照标注为 **v0.2.0 · 2026.12**；快照之后的增量记录在 PRD 和 SPEC 中。

[![DSH 多标签工作区产品设计 — 封面与总览](assets/figma-design-overview.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=0-1)

[打开 Figma 产品设计稿](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=0-1) · [打开「交互与状态」页](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)

[打开经反馈修订的「+ 新建终端与浏览器」提案](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3)

[![DSH 多标签工作区交互与状态设计稿](assets/figma-design-interaction-states.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)

### v0.4 上下文标签产品原型

最新产品原型把标签归属从一条全局标签栏改为**每个左侧上下文拥有自己的标签栏**：切换左侧菜单或会话时整组标签替换，切回时恢复该上下文的子标签与上次活动项。会话页保留 DSH 原生标题、PTC 控件和次级导航，只新增 `+` 操作。

[![上下文标签原型总览](docs/assets/context-scoped-tabs-overview.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)

[![上下文标签交互状态](docs/assets/context-scoped-tabs-interaction-states.png)](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189)

**交给其他智能体**是 v0.4 的关键工作流。蓝色入口保留在 DSH 原生会话标题右侧；选择目标智能体后，当前上下文转入目标会话，来源会话保留只读摘要与返回入口。原型覆盖默认、选择目标、进行中和完成四种状态。

[![蓝色交给其他智能体原型](docs/assets/blue-handoff-prototype.png)](docs/assets/blue-handoff-prototype.png)

为什么做、做什么见 [产品需求文档 PRD](docs/PRD.md)；状态机、存储上限、键盘/焦点契约、视觉参数、验收标准及已知设计与实现差异见 [功能与交互规范 SPEC](docs/SPEC.md)。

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
- **不联网、不埋点、不读取会话内容。**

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

## 工作原理

- 一个纯客户端 UI 插件只贡献一个 `shell.overlay` 条目：订阅 `ctx.layout.panelInfo`，点击标签时调用 DSH 自带的 `ctx.layout.selectPanel()`。不替换 DSH 的布局，也不改动其他插件的主面板。
- 标签栏在主内容列顶部预留 36px；主内容列定位采用防御式查找，DSH 的 frame 尚未就绪时会自动重试。
- 标签标题与图标来自 `sidebar.panellist` 的注册项；没有侧栏入口的主面板会回退为面板 id 与通用图标。
- 状态保存在 `localStorage` 的 `dsh.tabworkspace.v1` 中，只包含面板 id、顺序与当前激活 id。
- 构建：[scripts/build.mjs](scripts/build.mjs) 用 esbuild 把 [src/](src/) 打包成 DSH 模块表格式的 [client.js](client.js)。React 保持外部依赖，由 DSH 模块表提供。
- 更多细节：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 兼容性

| 环境 | 状态 |
|---|---|
| macOS 桌面版 DSH 0.3.0-rc.4 | 已验证 0.1 核心基线：左侧菜单开标签、切换、关闭、+ 选择、重启恢复；0.2.2 与 0.3.0 自动化门禁通过（这两个版本未在原生 Desktop 重新手测） |
| macOS DSH Web 0.3.0-rc.4（Chromium） | 已在 npm 0.2.1 验证：侧栏开标签、拖拽排序及刷新持久化、右键关闭、+ 重新打开；0.2.2 全新 profile 安装与界面加载通过；npm 0.3.0 在全新隔离 profile 中按精确版本安装（安装产物哈希与仓库构建一致），标签栏在 Chromium 中加载成功。运行状态切换用 jsdom 覆盖，尚未在真实进行中的回合里做视觉验收。未发布的当前工作树另做了 DSH Web 0.3.0-rc.4 Chromium 实测：在顶部中间标签栏 `+` → 新建终端会新增「终端」标签，在中间内容区显示可交互 zsh 并执行 `echo TABW_MAIN_OK` 成功；Shell 选单列出 zsh/bash，选择 bash 又新增一个中间「终端」标签并显示 bash 提示符，关闭同级后原终端仍可交互；`+` → 新建浏览器新增「浏览器」中间标签，原生工具栏位于中间区域，输入 https://example.com 成功加载；切组标签后原终端与已加载页面保持，关闭当前终端会选中相邻浏览器标签。刷新页面后仅恢复持久化标签（实测只剩「对话」，无幽灵标签）；右侧栏未打开 |
| Windows/Linux 桌面版；其他 DSH Web 浏览器与系统 | 尚未测试 |
| 其他 DSH 版本 | 尚未测试；manifest 声明 `engines.dsh: ^0.3.0-rc.4` |

插件依赖 DSH 客户端扩展点（`shell.overlay`、`ctx.slots`、`ctx.layout.panelInfo`、`ctx.layout.selectPanel`、`ctx.sessions.list`、`ctx.uiSession.sessionStatus`、`ctx.sidebarRight`、`ctx.sidebarRightTabs`、`ctx.shortcuts`）；终端 Shell 列表还读取可选的 `ctx.webTerminals`。将来 DSH 若调整这些接口可能需要适配；升级前请按 [docs/VERIFICATION.md](docs/VERIFICATION.md) 做回归。

## 数据与隐私

- 不发起网络请求，不做分析或遥测。
- 不新增对会话内容、凭据或文件的访问。
- 本地状态：DSH Web 源下的 `localStorage['dsh.tabworkspace.v1']`（标签 id、顺序、激活 id）。清除该键即可重置标签栏。
- 运行圆环只读取 DSH 内存中的会话 `running` 事实及当前会话的子智能体目录；活动不落盘，也不为判断运行而读取消息正文。
- 新建终端 / 浏览器标签复用 DSH 自己的终端/浏览器渲染器与服务；每个实例注册一个有效的 main 面板，不增加网络请求或标签栏存储键。
- 图标来自已安装的 DSH 插件；每个图标都有错误边界保护。
- 安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 已知限制

- **同一个全局面板只有一个标签**：DSH 的 keyed `main` 槽位是单实例，不支持重复打开同一面板。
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
npm test          # node:test 状态/控制器/布局/bundle + React/jsdom UI 测试
npm run check     # 包与仓库就绪检查
npm run verify    # build + test + check
```

请编辑 [src/](src/)；[client.js](client.js) 是构建产物，不要手工修改。

## 贡献、安全与许可证

- [贡献指南](CONTRIBUTING.md) · [安全策略](SECURITY.md) · [行为准则](CODE_OF_CONDUCT.md)
- [更新日志](CHANGELOG.md) · [产品需求文档 PRD](docs/PRD.md) · [功能与交互规范 SPEC](docs/SPEC.md) · [Figma 产品设计稿](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)
- [架构说明](docs/ARCHITECTURE.md) · [验证清单](docs/VERIFICATION.md) · [发布手册](docs/PUBLISHING.md)
- MIT © yuyang-lion
