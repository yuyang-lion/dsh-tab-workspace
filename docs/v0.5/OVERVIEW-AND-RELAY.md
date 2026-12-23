# 工作台总览与接力回传（v0.5 开发候选）

> Figma 提案页：**09 · 提案 · 工作台总览与接力回传**（node-id=66-30）。  
> 状态：本地开发候选，已构建客户端包并纳入 0.5.0 版本；尚未发布到 npm。

本版在 v0.4 的上下文标签和「交给其他智能体」之上增加两条互相独立的主线：**只读的跨上下文总览**与**有确认的回程传递**。没有恢复旧的全局累计标签栏，也没有实现自动多智能体编排。

![隔离 DSH Web 中真实打开的工作台总览](../assets/v05/overview-live.png)

## 1. 跨上下文总览（09A–09B）

### 入口与快捷键

- 会话标题栏右上方、交接按钮左侧的「工作台总览」入口（覆盖在上下文有子标签时也保持可见）。
- 全局面板上下文（顶部插件标签栏）右侧的「工作台总览」按钮。
- 全局快捷键：macOS / Windows Desktop 与 Web 为 `Mod+Shift+K`（显示为 ⌘⇧K / Ctrl⇧K）。对话框打开时 ⌘K / Ctrl+K 聚焦搜索。

### 行为

- 只在用户显式呼出时显示；Esc、遮罩点击或成功跳转后立刻关闭，并回到原/目标上下文自己的标签栏。
- 按上下文分组展示该上下文的**子标签**（终端、浏览器、面板），不把对话根节点伪装成子标签。
  - 对话上下文显示「对话」徽标、会话标题、当前上下文标记。
  - 全局面板上下文使用其插件标签作为组标题/徽标。
- 类型筛选：全部 / 终端 / 浏览器 / 面板；计数始终来自全部上下文的标签，不随搜索或筛选缩水。
- 搜索覆盖完整标签标题、类型（终结/浏览器/面板的本地化名）和上下文名/徽标；命中上下文名时保留该上下文下的该类型标签。搜索无结果有独立空状态。
- 列表按**最近使用**排序（`lastSeen` 降序）；运行中只做徽标与计数，不参与排序。
  - 终端运行中来自 DSH 终端现有状态（已连接且 `info.state === 'running'`，即终端进程仍存活）；浏览器来自现有 `frame.loading`；面板没有活动状态则不显示标记。不新增加后台任务。
- 右侧预览：类型、运行中、完整标题、所属上下文、跳转说明及实时快照。
  - 终端快照由 DSH 终端状态中已有的 snapshot 帧替换、后续 output 帧累积，去 ANSI、折叠回车并按行/列裁剪；不会额外启动终端或命令。
  - 浏览器预览展示当前 URL/标题/加载状态/错误状态。
  - 面板预览只给上下文说明，不抓取、不复制其内容。
- 键盘：↑/↓ 循环选择，Home/End 跳端点，Enter 打开选中标签，Esc 关闭，Tab 焦点留在对话框内。双击可选中并打开。
- 跳转：仅把目标上下文设为当前并激活该标签；不移动、不合并、不复制任何标签。其他上下文的标签顺序、活动项与持久化内容保持不变；针对非原生目标只更新目标上下文的最近使用标记与活动项。

### 数据与实现

- `src/overview/logic.js`：纯筛选/搜索/选择/终端预览逻辑，可在 Node 下直接测试。
- `src/overview/Overview.jsx` + `overview.css`：对话框、键盘、预览与入口样式。
- `src/controller.js`：新增 `getOverviewSnapshot()`、`subscribeOverview()`、`openOverview()`、`closeOverview()` 与 `jumpToOverviewItem(contextKey, tabId)`。总览投影是只读的；活动更新会节流刷新快照，停止时清理定时器。
- `src/native-tabs.js`：已有终端/浏览器视图的订阅缓存（不创建新终端），暴露 `preview(id)` 给控制器。

## 2. 接力回传（09C–09E）

### 入口与主流程

1. **交接关联**：通过「交给其他智能体」创建新会话成功后，客户端在宿主 ledger 记录 `{sourceSessionId, targetSessionId, mode}`。即使 ledger 写入失败也不会阻断交接创建（只记录 warn；该会话暂不显示来源条）。
2. **接手会话来源条（09C）**：当 ledger 中当前会话是某次交接的 target 时，在会话标题/视图标签下方显示固定来源条：
   - 返回箭头 +「接手自」+ 可点击打开原会话的来源标题；
   - 模式（最新状态（推荐） / 完整记录）；
   - 「查看交接简报」弹出该次交接的时间、模式与范围说明；
   - 右侧「回传结果」；每个交接此版本只允许一次回传，已有回传后按钮变为禁用的「已回传」。
   - 来源条显示时给宿主 header 加 `data-dsh-tabw-sourcebar` 并预留高度，不覆盖第一条消息。
3. **回传弹窗（09D）**：点击「回传结果」打开可编辑摘要弹窗：
   - 草稿默认取接手会话最新一条可见的 assistant 报告（`draftReturnSummary`），没有则给出「已完成交接续做，结果如下：」的空骨架；可继续编辑，上限 12000 字符。
   - 接收方卡片显示原会话标题；附带项默认选中「关键结果」「文件与提交」，「完整对话记录」默认不选，可任意切换。
   - 附带项是**引用**而非整段复制：
     - 关键结果：在摘要后标出可复验要点；
     - 文件与提交：宿主从接手会话工作目录只读读取 `git rev-parse --short HEAD` 与 `git status --porcelain`（2.5s 超时、有界输出），记录工作区/HEAD/变更路径；
     - 完整对话记录：仅写接手会话标题与 ID，便于回看。
   - 取消、关闭、Esc、遮罩关闭（提交中不关闭）；确认后只发一个请求，失败留在弹窗并显示错误。
4. **回传送达（09E）**：确认后：
   - 宿主在原会话的 append-only 日志中追加一条 `user/message`（`surfaceOp: 'append'`），`source` 为：
     - `kind: 'tab-workspace/handoff-return'`
     - `form: 'relay'`
     - `source.handoffReturn = { returnId, handoffId, fromSessionId, fromTitle, toSessionId, summary, createdAt, deliveredAt, attachments }`
   - 该消息**不创建 turn/inbox 项、不调用 prompt、不启动原智能体**。原会话既有历史不变；此后模型上下文仍会在需要时包含该 user 消息。
   - 客户端切回原会话；真正加载的聊天视图通过排他的 `conversation.chat.node` 定义（key `handoff-return`）把该消息渲染为带来源的回传卡片：蓝边卡片、摘要要点（绿色 ✓）、附件 footer、时间/来源提示。
   - 卡片下方是显式「仅保留 / 让原智能体继续」操作条；在 ledger 状态确认前只显示「正在确认回传状态…」，不显示任何可执行按钮，确认失败显示重试。在此之前不会 retain 或 prompt 原会话。
   - 「仅保留」调用 action 路由记录 `kept`，操作条换成「已保留 · 原智能体未启动」与仍可点击的「让原智能体继续」；不发送消息。
   - 「让原智能体继续」才 `sessions.retain(sourceId, {source:'controllerOperation', connection:true})` 后以普通用户输入队列发送一条 follow-up 提示（经 `session.prompt([...], 'queue')`）。提示明确来自该接手会话的回传摘要，并要求基于其继续原任务。随后 action 路由记录 `continued`，操作条换成「已让原智能体继续。」。
   - 重复投递同一 handoff：宿主返回原回传记录（`alreadyReturned: true`），不会追加第二条消息。

### 宿主权限与持久化

`index.js` 在原有 `handoff-title-refresh` 之外新增四个精确路径、`auth: 'required'`、要求 `x-dsh-tab-workspace-action` 的接口：

| 路径 | 方法 | 动作头 | 作用 |
|---|---|---|---|
| `/api/dsh-tab-workspace/handoff-ledger` | GET | `read-handoff` | 按 `sessionId` 读该会话的 handoff 与 return 记录（只读） |
| `/api/dsh-tab-workspace/handoff-link` | POST | `record-handoff` | 记录 source→target、mode；同对幂等 |
| `/api/dsh-tab-workspace/handoff-return` | POST | `deliver-return` | 校验草稿、解析/恢复会话（不发起 turn）、追回传消息并写 ledger |
| `/api/dsh-tab-workspace/handoff-return-action` | POST | `return-action` | 记录 `keep` / `continue` 选择与时间戳 |

- 所有接口继续要求 owner principal；请求体必须是 JSON 且有界（link/ledger 8 KiB，return 64 KiB）。
- Ledger 由 `handoff-ledger.js` 管理，落在 `$DSH_HOME/state/dsh-tab-workspace/handoffs.json`（默认 `~/.dsh/...`）；目录 0700、文件 0600、临时文件原子 rename。读取损坏/未知版本文件时回退空 ledger，不破坏服务；写失败返回 503 `ledger_write_failed`。
- 宿主在需要时通过 `sessionController.resolveAgent(sessionId)` 恢复已存档的会话（只恢复运行容器，不产生模型 turn），然后追加事件并 `sessions.flush`。
- Ledger 只存关联和回传状态；会话历史仍以 DSH 会话日志为准。旧版 `client.js`/宿主组合在热加载不同步时：无 ledger 时只是没有来源条；标题刷新和交接创建不受影响。

## 3. 仍待产品确认（不在本版擅自扩 scope）

1. **回传送达后的默认动作**：本版遵循原型暂定——不自动启动原智能体，等「让原智能体继续」显式点击。是否提供“送达即继续”的设置留待后续定义。
2. **总览默认排序**：本版按最近使用优先，运行中只提示不置顶。
3. **同一交接链多次回传**：本版每个 handoff 链接只允许一次回传；链式多轮回传与最终结果采纳标记未定义，宿主对重复投递幂等返回首次结果。

## 4. 验证

- `npm run verify`：构建 + 全量自动测试 + 仓库检查。当前 **102 项测试全部通过**：原有 74 项继续通过，新增总览/回传纯逻辑（`tests/v05-logic.test.mjs`）、ledger、宿主路由与 jsdom/React 真实构建包集成测试（总览、来源条、回传弹窗、回传卡片、继续/保留）。
- **隔离 DSH Web 0.3.0-rc.4（临时 DSH_HOME + web 模板 smoke profile + 本地 link，独立 CUA Chromium）**：真实加载构建后的插件，经 UI 的 `+` 在「插件」上下文创建真实终端并输入命令，创建面板子标签；在「自动化任务」上下文创建第二个终端；打开总览后验证了分组、类型计数、终端/面板行、当前上下文标记、「2 个正在运行」及右侧预览，并确认入口、Esc 关闭与只读投影。截图见 `docs/assets/v05/overview-live.png`。在实机走查发现初版只缓存 snapshot 帧导致空闲重连终端预览为空，已改为 snapshot + output 增量累积并补单测；本轮未再完整重放最终构建的终端输入实机流程。
- **回传流程**：宿主路由、ledger 单一回传/幂等/动作状态、消息 source round-trip、回传节点定义、来源条/弹窗/回传卡片 UI 交互、继续显式触发均已由自动测试覆盖。**真实 DSH UI 的端到端回传（含冷会话恢复、uiConversation 排他节点真正渲染、宿主 `resolveAgent` 恢复空会话）尚未在本轮实机完成**，列入发布前手动验证清单。
- **独立 UI/UX 评审已应用**：回传弹窗成为真正的键盘模态（Tab 圈定、焦点恢复、背景 inert）；回传卡片仅在 ledger 确认状态后才显示可执行操作条，刷新失败显示重试；「仅保留」仍可再选「让原智能体继续」；并发/重复投递返回已回传时留在弹窗并说明、不丢弃编辑；搜索框快捷键提示读取真实 shortcuts catalog；来源条按自身所属 header 定位并在 ledger 读取失败时给出重试条；修正保留加载文案、无标签空状态、筛选后的列头计数与当前上下文说明。未添加来源条加载骨架；来源条在 ledger 首次读完后出现。

### 手动复验要点

- [ ] 从有子标签的会话/全局面板打开总览；验证入口、⌘⇧K、筛选、搜索、预览、↑↓、Enter 跳转、Esc 后标签栏归属不变。
- [ ] 终端有输出时预览显示真实尾部输出；另一个空闲终端无输出时显示空提示。
- [ ] 完成一次真实「交给其他智能体」后，接手会话出现来源条、模式和简报；刷新后仍在。
- [ ] 点「回传结果」，编辑摘要、切换三个附带项、取消与 Esc；确认后应跳到原会话并出现回传卡片；原会话日志只有新追加的一条回传 user 消息，turn 数/运行状态不变。
- [ ] 查看「仅保留」后刷新仍保留选择；点击「让原智能体继续」才出现一条用户 follow-up 并让原会话开始运行。
- [ ] 两个标签页同时点确认/重复 POST：只出现一条回传消息，第二次返回同一记录。
- [ ] 原会话是冷会话时仍能收到并显示回传；接手会话标题改过后，历史回传卡片仍显示当时的来源快照。
