# 交给其他智能体

> 2026-12-23：原独立插件 `dsh-agent-handoff@0.1.0` 已合并进 `dsh-tab-workspace` 的 v0.4 开发候选；独立插件已从 desktop profile 移除。本文保留交接功能的完整实现说明，截图位于 `docs/assets/handoff/`。

在 DeepSeek Harness 的当前会话标题栏里，把会话交给另一个可用智能体。

点击标题栏里的「交给其他智能体」图标，选择模型、推理强度与交接上下文，点击「开始会话」后：

- 在**当前会话所在的工作区**中新建一个会话（不复用、不修改原会话）；
- 新会话标题由 DSH 根据交接上下文自动生成摘要名称，不再使用所选智能体的显示名称；
- 切换新会话到所选模型与推理强度；
- 把交接上下文作为首条消息发送，并自动打开新会话页面；
- 原会话仍保留在工作区列表中，不变。

![默认弹窗](assets/handoff/handoff-dialog.webp)

## 已实现

- 标题栏里的无框交接图标按钮（`conversation.session.header.utilities`，位于第二行视图标签栏最右端；悬浮提示与可访问名称均为「交给其他智能体」）。
- 基于 DSH 真实模型目录的智能体选择器：读取 `ctx.modelDirectories.directoryFor(sessionId)` 的 `groups`，支持搜索，并显示每个模型的可见名称、模型 ID 与可用推理强度。默认选中源会话当前使用的模型与强度。
- 上下文两种模式：**最新状态（推荐）** 与 **完整记录**。界面使用用户确认的完整说明文案。
- 开始会话：创建当前工作区的新会话 → 选择目标模型与推理强度（`directory.select`）→ 发送首条交接消息（`session.prompt`）→ 打开新页面（`uiWorkspace.openSession`）。
- 失败时保留弹窗并在底部显示错误；弹窗支持点击遮罩、关闭按钮与 Esc 关闭（提交期间不关闭）。

### 入口图标

按 Figma 设计稿「08 · 提案 · 交接图标精简」v0.2 实现：默认态只有交接双箭头，去掉蓝色底、描边与常驻圆点。`32×30` 只是透明点击热区，位置保持 `top: 43px; right: 24px`。箭头在 `16×16` 网格上重绘为对称矢量，圆头圆角、`1.5px` 线宽、品牌蓝 `#2E5BC2`（不是位图，随高分屏清晰渲染）。

交互状态：悬停只出现中性底色且没有描边，按下底色加深并把图标压深到 `#1F49A8`，键盘焦点使用 `2px` 焦点环；未读提醒是可选状态，仅当传入 `unread` 时显示 `4px` 的 `#4C8BF5` 小圆点，默认不显示，不引入额外的未读持久化逻辑。

### 会话标题

新会话**不调用 `session.rename`**。在 DSH 中，显式重命名会写入 `user` 来源的 `session/title` 并固定标题，使自动标题提供器不再运行。把标题留空后，DSH 自带的会话标题服务会在首条交接消息发出后，根据交接上下文生成摘要标题，并在后续对话中继续更新；因此顶部标题栏与左侧会话列表显示的是上下文摘要名称，而不是模型名称或手写后缀。

DSH 对全新会话的第一次自动摘要请求可能在主请求刚建立路线时失败，只留下按首句截断的 `fallback` 占位标题。为此宿主伴随模块 `index.js` 提供本机回环路由 `POST /api/dsh-tab-workspace/handoff-title-refresh`：客户端在打开新会话后于后台调用它，请求需带 `x-dsh-tab-workspace-action: refresh-title`，宿主只对仍为 `fallback` 的来源调用 DSH 自己的 `ctx.sessionTitle.refresh(session)` 并最多重试三次。已有提供器摘要或用户手动重命名过的标题会被跳过，不会被覆盖；界面也不会因等待摘要而阻塞。

> 运行中实例提示：如果 DSH 启动时加载的是旧版空宿主入口，重新加载插件或重启 DSH 后新的刷新路由才会生效；仅客户端热更新时该路由会返回 404，后台刷新会静默放弃，不影响会话创建与发送。

![模型选择器](assets/handoff/model-picker.webp)

## 上下文如何生成

### 最新状态（推荐）

只读取原会话事件窗口里最新的真实用户指令（忽略 runtime-context、skill 注入等 synthetic `user/message`），与最近一条含可见文本的 assistant 消息，再附上当前工作区名称/路径和原会话记录的存放路径。不会把历史全文塞进新会话提示。

原会话记录路径来自 DSH 内置的会话 Markdown 导出（与「Copy Session as Markdown」使用同一 `api/session.markdown` 路由）：解析其中 `Session file:` 的 fenced block。该文件是带 zstd 压缩的 JSONL，读取时需按 zstd 多帧解码。

### 完整记录

请求同一个内置导出路由取得 DSH 格式化的完整历史 Markdown，并把整份记录嵌入首条交接消息。DSH 的 Markdown 导出只包含人类用户消息、最终回复与可折叠的过程摘要，不含 reasoning 块。

![完整记录已选中](assets/handoff/full-record-dialog.webp)

## 安装

交接功能现已作为 `dsh-tab-workspace` 的一部分构建和安装，不再单独安装插件。在仓库根目录运行：

```bash
npm run verify    # 构建 client.js 并运行全部 74 项测试 + repository checks
```

原有 `dsh-agent-handoff` 目录保留为迁移前的本机备份（不是 git 仓库，也不应再作为独立 bundle 启用）。merged bundle 使用本仓库自身的 esbuild 开发依赖，运行时没有额外依赖。

## 验证记录

**合并后复验（2026-12-23，隔离 DSH Web 0.3.0-rc.4 Chromium，临时 DSH_HOME / `native-check` profile、local link、driver-owned browser）：** 新建只回复约定短语的源会话后，用合并进 `dsh-tab-workspace@0.4.0` 候选的 bundle 分别点击交接并选择「最新状态」与「完整记录」→「开始会话」。两次均在同工作区创建并打开新会话，选择 `opencode-go/deepseek-v4.1-flash`；最新状态首条消息含最新真实指令、最新助手报告、工作区路径和记录路径（无完整记录标签），完整记录首条消息含 `<原会话完整记录>` 块（含源用户指令和回复、记录路径、无 reasoning 块）。两个新会话标题都从 fallback 变为 provider `session-title-first-prompt-llm` 摘要，各自出现两次 `session/title-llm-request`（与自动尝试 + 客户端触发的宿主刷新一致）。原源会话仍在侧栏、记录未改写。临时 `DSH_HOME`（含复制的凭据文件）、服务与浏览器在检查后已删除。

**合并前实机记录（2026-12-21，独立插件安装态，DSH Desktop 0.3.0-rc.4）：**

1. 安装后标题栏出现「交给其他智能体」按钮，打开弹窗显示源会话标题与正确的工作区。
2. 智能体选择器确实列出当前配置中可用的模型组（包含 DeepSeek Account / opencode / opencode-go 等），搜索、选择与推理强度切换可用；测试会话的默认选中为 `DeepSeek V4.1 Flash 1214`（opencode-go），与当前默认模型配置一致。
3. 在测试会话上以「最新状态」点击「开始会话」，在同为 `dsh` 的工作区中新建并打开会话。新会话日志中的 `model/selection` 为 `provider=opencode-go, model=deepseek-v4.1-flash`；首条消息包含最近用户指令、上一助手最新进展、工作区路径和原会话记录绝对路径，且不包含旧历史全文。
4. 在测试会话上以「完整记录」再次开始会话，新建并打开会话。新会话首条消息包含完整嵌入的 `<原会话完整记录>` 与 `Session file:` 路径，随后正常完成并回复。
5. 两个新模式的新会话都在 `dsh` 工作区列表出现，原会话仍在；临时测试会话已全部归档，未改动用户会话内容。

> 标题说明：第 3、4 项是在旧版本上完成的流程验证，当时的新会话被显式重命名为模型名 `DeepSeek V4.1 Flash 1214` / `DeepSeek V4.1 Flash 1214 (2)`。该行为已被本次改造移除：`launchHandoff` 现在只创建会话、选择模型、发送交接消息并打开页面，不再调用重命名；标题交由 DSH 的摘要标题服务生成。相关回归测试见 `tests/handoff-logic.test.mjs` 中的 `launchHandoff leaves the new session title to DSH context summarization`。

> 标题改造实机核查：在运行中的 DSH 0.3.0-rc.4 触发一次新交接后，新会话日志只有 `session/title` 的 `fallback` 与随后的 `session-title-all-prompts-llm` 自动摘要请求，确认不再写入模型名的 `user` 标题；该次自动请求未在观察窗口内产出摘要，因此增加了上述显式刷新重试。宿主路由的权限、跳过与重试行为由 `tests/handoff-host.test.mjs`、`tests/handoff-logic.test.mjs` 覆盖；入口图标的几何与状态样式由 `tests/handoff-icon.test.mjs` 回归。合并后 `npm run verify` 共 74 项通过（其中交接相关 20 项：18 项迁移 + 2 项合并后 UI 集成；宿主路由路径与 header 名已改为 `dsh-tab-workspace` 命名空间）。

![最新状态生成的新会话页面](assets/handoff/latest-state-session.webp)

## 已知范围

- 「智能体」列表来自 DSH 当前模型目录中的全部可用模型组，不只是名称带 DeepSeek 的模型；这符合“当前模型配置的可用智能体”的实际来源。
- 推理强度选项由每个模型的 `reasoning.efforts` 元数据决定，不同模型可能不同。
- 原型里仅作示意的 Fast 开关与「打开方式：终端」本版未实现；当前 DSH 的 `ModelSelection` 只接受 provider/model/reasoningEffort，并未提供可编程的终端会话创建接口。本版只以聊天新会话方式打开。
- 当前会话记录读取依赖 DSH 内置的会话 Markdown 导出路由；若运行环境中该内置插件被移除，开始会话会明确报「无法读取原会话记录」并保留原会话。

## 文件

- `src/handoff/client.jsx`：标题栏入口、弹窗、智能体选择器与上下文选择。
- `src/handoff/icon.js`：Figma v0.2 交接箭头的矢量路径、尺寸、线宽与图标色彩常量。
- `src/handoff/handoff.js`：创建交接会话、切换模型、发送交接上下文并打开新页面（不重命名标题）。
- `src/handoff/logic.js`：消息抽取、记录路径解析、提示词构建与模型辅助函数。
- `src/handoff/i18n.js` / `src/handoff/styles.css`：中英文文案与 DSH 主题样式。
- `index.js`：宿主伴随模块，提供受所有者鉴权保护的标题刷新重试路由。
- `client.js`：可安装的 DSH Web 客户端包（由 `scripts/build.mjs` 生成）。
- `tests/handoff-icon.test.mjs`、`tests/handoff-logic.test.mjs`、`tests/handoff-host.test.mjs`：交接相关 Node 单元测试（共 18 项通过）。
- `tests/view.test.mjs`（17 项，原 15 + 新增 2）：真实构建 bundle 的合并后 handoff UI 集成测试，覆盖入口/弹窗、最新状态与完整记录、`开始会话`、模型选择、首条 prompt、`uiWorkspace.openSession`、`POST api/dsh-tab-workspace/handoff-title-refresh` 和弹窗关闭。
- `src/index.js`：组合标签工作区和交接的客户端 `apply`/`inject`；`index.js` 同时承载标签宿主空入口与交接的标题刷新路由。
