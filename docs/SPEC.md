# 功能与交互规范（SPEC）— DSH Tab Workspace

| 项目 | 内容 |
|---|---|
| 规范版本 | 对齐已发布的 **v0.3.0** 与未发布的 **+ 原生新建增量**（2026-12-20；工作树） |
| 状态 | 已实现行为的工程契约；用于开发、测试、设计验收和下一轮迭代 |
| 产品背景 | 见 [PRD.md](./PRD.md) |
| 视觉/交互设计来源 | [Figma · DSH Tab Workspace · 多标签工作区设计稿](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)，设计快照 v0.2.0 · 2026.12；按用户反馈修订的 [05 · + 新建终端与浏览器提案](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3) |
| 代码基数 | `package.json` v0.3.0；`src/` + 生成的 `client.js`（工作树含尚未发布的 + 原生新建增量） |
| 配套验证 | [VERIFICATION.md](./VERIFICATION.md) · [COMPATIBILITY.md](./COMPATIBILITY.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) |

本文用 **MUST / SHOULD / MAY** 描述契约。所有数值为当前实现值；若未来有意改变，须同步更新本文件、对应测试与 [Figma 设计稿](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=1-3)。

> **v0.4 规划中（2026-12-21）**：按用户最终反馈，下一版本改为“左侧上下文拥有自己的标签布局”，并以 [v0.4 SPEC](./v0.4/SPEC.md)（含升级兼容 HostPort 契约）为准。本文以下仍是已实现/已发布基线与未发布原生动作增量的记录，**旧全局累计标签语义在 v0.4 实现前不再作为新版本验收依据**。

## 1. 范围与术语

| 术语 | 定义 |
|---|---|
| 全局面板 / panel | 在 DSH 主内容槽注册、可通过 `ctx.layout.selectPanel(id)` 切换的 UI 单元。 |
| 对话 / Chat / `conversation` | 固定的第一个标签；在 DSH layout 中用 `activePanelId = null` 表示，插件内部规范化为 `'conversation'`。 |
| 面板 id | 非空字符串且不是 `'conversation'`。仅把 id 当数据，不解释为代码。 |
| 标签 / tab | 标签栏中的入口；含固定 Chat 和至多 `MAX_TABS - 1` 个面板。 |
| active | 当前标签；MUST 存在于 `tabs`，并在 DSH 切换完成后与 layout 活动面板一致。 |
| live main | 当前 `ctx.slots.entriesOfSlot('main')` 中 `options.key` 为字符串的集合。 |
| 目录 / catalog | 可显示标签与 `+` 选择器的元数据投影，来自 main + `sidebar.panellist` 槽位。 |
| 原生动作 / nativeActions | `+` 菜单中由 DSH guide 暴露的新建终端 / 新建浏览器入口；选择后创建中间标签栏的真实主标签，不是右侧栏标签。 |
| 关闭历史 / closedStack | 仅当前运行内存的 LIFO id 列表，最多 25 项，不持久化。 |
| 运行中 / running | DSH 客户端状态 `SessionStatus.running === true`，或未知状态时会话摘要 `running === true`；不是未读、失败或待用户交互的同义词。 |
| 当前会话 | `sessions.list` 中 `retainedBy.mainView > 0` 的会话；固定 Chat 标签跟随它。 |

客户端插件边界：只注册一个 `shell.overlay` 组件，不注册 main 面板、Host 工具、会话事件；React 由宿主模块表提供。Client `inject` 为 `slots、locale、layout、sessions、uiSession、uiSession.sessionStatus、sidebarRight、sidebarRightTabs、shortcuts`；终端 Shell 列表还读取可选的 `webTerminals`。只读取宿主已有的运行事实与原生入口，不由文本/定时器推断。

## 2. 状态模型与存储契约

### 2.1 常量与数据结构

| 名称 | 值 / 定义 |
|---|---|
| `STORAGE_KEY` | `dsh.tabworkspace.v1`（DSH Web origin 的 `localStorage`） |
| `CONVERSATION` | `conversation` |
| `MAX_TABS` | 40（**包含 Chat**，即最多 39 个面板标签） |
| `GRACE_MS` | 2500 ms；启动时等待迟到插件注册/恢复的宽限期 |
| 最大关闭历史 | 25 个不同面板 id（LIFO） |
| React snapshot | `{ tabs: readonly string[], active: string, revision: number, nativeActions: readonly NativeAction[] }`，冻结对象，每次 emit 替换；活动变化也递增 revision（tabs/active 引用内容可不变）。`NativeAction = {kind:'terminal' 或 'browser', keys:string[], aria?:string, hasShellMenu:boolean}`，由 DSH guide 与快捷键目录实时推导，不持久化 |
| 标签活动查询 | `runtime.isTabRunning(id): boolean`；当前仅 `id === 'conversation'` 可能为 true，不在持久化数据中 |
| 持久化形状 | `{ "tabs": string[], "active": string }` |

不变量：

1. `tabs[0] === 'conversation'`，没有重复 id，长度 `1..40`。
2. `active ∈ tabs`；若非法/不在列表则回退 `'conversation'`。
3. 只持久化 id 和顺序/活动项；不保存标签标题、图标对象、会话内容、关闭历史或任何凭据。
4. 运行中打开的集合/顺序和 `serializeState()` 写出的状态 MUST 保持同一容量上限。

### 2.2 解析、清洗与序列化

- `normalizeTabs(value, maxTabs = 40)`：始终将 `conversation` 放在首位；忽略非数组、非字符串、空字符串、`'conversation'` 作为面板项、重复项；从输入顺序取到上限（含 Chat）。
- `parseStored(raw)`：接受 JSON 字符串或对象；损坏 JSON、数组、非对象 → `{ tabs:['conversation'], active:'conversation' }`；`active` 不在清洗后的 tabs → Chat。
- `serializeState(tabs, active)`：先走 `normalizeTabs`，再确保 active 在 tabs 内；只输出小写两个字段的 JSON。

### 2.3 容量策略（v0.2.2 起）

`openPanel(tabs, id, maxTabs = MAX_TABS)`：

- 若 id 非面板 / 已存在 → 原数组（引用不变）。
- 未满 → 追加到末尾。
- 满额 → **保留 Chat 与最新的 `limit - 2` 个面板，再追加新面板**；即淘汰索引 1 的最旧可关闭面板，而不是丢失新活动项或最末项。

控制器在**运行期**自动淘汰（layout 新激活、满额重开）时，将淘汰项记录进 `closedStack`；因此内存 tabs、active 与持久化序列化结果一致，不会出现 41 个标签刷新后新 active 消失。

**启动构造的例外**：构造阶段若 DSH 已激活一个不在已存储 tabs 中的非 Chat 面板，且存储 tabs 已满，`openPanel` 会淘汰最旧面板以保证当前 active 被表示；这条路径不写 `closedStack`（也未开始订阅），所以 `hasClosedTab()` 不会把该启动淘汰项视为可重开历史。

### 2.4 初始化与恢复

1. 读取并解析 localStorage；`tabs = normalizeTabs(stored.tabs)`。
2. 读取宿主当前 `layout.panelInfo.getSnapshot().activePanelId`；缺失/null → Chat。
3. 若宿主启动时已有非 Chat 面板：若其 id 不在 tabs，按 `openPanel` 追加以保证 active 被表示。
4. 若宿主启动在 Chat，且 `stored.active` 是仍保留在 tabs 中的面板 → 设 `restoreCandidate`。
5. `start()` 订阅 layout、main、sidebar、locale；设 `startedAt`；启动宽限 timer；立即尝试恢复。
6. `tryRestore()`：仅当 layout 仍为 Chat、candidate 的 main 已 live 时调用 `selectPanel(candidate)`；layout 变化后 `syncActive` 接管。若超过宽限期仍未 live，candidate 清除。
7. `syncRegistry()`：超过宽限后按 live main `pruneToLive`；移除未注册面板；若 active 被移除回退 Chat 并持久化。宽限前保留未知标签并在 registry 事件时重试恢复。
8. 默认 timer 在 `graceMs + 60 ms` 时再触发一次 registry 同步，防插件稍晚注册；`stop()` 清 timer/订阅/候选。

注意：若 DSH 启动时已经选择了某非 Chat 面板，宿主当前状态优先于历史 `stored.active`；恢复只用于“宿主从 Chat 开始”的路径。

### 2.5 恢复历史与淘汰清理

- 单关或批量关闭把 id 记入 `closedStack`；记录前去重（同 id 旧位置删掉再压栈），超 25 时丢最早记录。
- `reopenClosedTab()`：从栈顶弹出，跳过非面板、已打开、非 live 项；找到首个可恢复项后追加末尾、设 active、清掉该 id 的其他旧记录及被自动淘汰项历史，持久化并 `chooseTab(id)`。
- `hasClosedTab()`：从栈顶向后找，若存在不在 tabs 且 live 的 id 则 true；供菜单「重新打开」与 `+` 行显示。
- **手动重开清理**：layout 激活一个已经关闭的 id 时，`syncActive` 把它从 `closedStack` 全部移除。通过侧栏或 `+` 正常打开已关闭面板都走此路径。
- 批量关闭按传入 `closed` 的顺序记录，所以 LIFO 下先重开最右侧项。

### 2.6 恢复/卸载生命周期

- 重复 `start()` 在已 start 时返回 no-op；`stop()` 幂等：停用 layout/slots/locale 订阅、清 grace timer、清 restoreCandidate、置 stopped，避免 HMR/卸载后继续 emit。
- localStorage 读/写异常、layout/slots/locale 缺失或抛错、第三方 label thunk 抛错都被捕获；状态保底降级而非让宿主白屏。
- 多个窗口共享同 origin 存储：当前无 `storage` 事件合并，**后写覆盖**，属于已知边界。

## 3. 控制器命令契约

`createTabWorkspaceRuntime(ctx, { storage, now, graceMs })` 暴露：

| 命令 | 前置/规则 | 状态变化与宿主调用 |
|---|---|---|
| `chooseTab(id)` | 任意 | Chat→`selectPanel(null)`；面板→`selectPanel(id)`。不直接改 tabs/active，等 layout 通知驱动；异常捕获。 |
| `closeTab(id)` | id 必须为已打开的非 Chat 项 | 应用 `closePanel`；记录历史；持久化+emit；若关闭的是 active，用右邻→左邻→Chat 的 `select` 调用 `chooseTab`。 |
| `reorderTab(id,targetId,after)` | 仅 closable id；target 为 null/合法 tab | 纯函数生成新顺序；无变化返回 false 不写；变化则持久化+emit，不改 active、不调用 layout。 |
| `closeOtherTabs(id)` | id 在 tabs；至少有一个其他可关闭 tab | 保留 Chat+目标（目标 Chat 则只留 Chat）；目标变 active；被关 id 入历史；需要时 chooseTab。无变化 false。 |
| `closeRightTabs(id)` | id 在 tabs 右侧有可关闭项 | 保留到 id 为止；若 active 被关则 active=id 并选择；否则 active 不变；入历史；无变化 false。 |
| `reopenClosedTab()` | 历史有 live 可恢复项 | LIFO 恢复，追加末尾并 active=id；持久化/emit/chooseTab；无可用返回 false。 |
| `hasClosedTab()` | 只读 | 是否存在 live 且未打开的历史项；驱动上下文菜单和 `+`。 |
| `getCatalog()` | 每次调用重新计算 | 返回 `{ metadata: Map<id,{label,icon}>, panelMetadata: [{id,label,icon,order,sequence}] }`。 |
| `subscribe(fn)` / `getSnapshot()` | `useSyncExternalStore` 接口 | 订阅 emit 通知；返回冻结 snapshot。活动变化也会 emit。 |
| `isTabRunning(id)` | 只读 | 当前是否为 Chat 且当前会话树在运行；见 §3.1。 |
| `openNativeAction(kind, {shellPath? , url?, replaceId?})` | `kind` 为 `terminal`/`browser`、guide `new` 存在且 DSH 原生 body 可用 | 分配 live-only main occurrence；注册动态 main→加入 tabs/active→selectPanel。成功 true。见 §3.2。 |
| `loadNativeShells(signal)` | 可选 `webTerminals.launchShells(sessionId, signal)` | 返回 DSH 的 `{shells,selectedShell}` 供 `+` Shell 子菜单使用；缺服务/无会话时 reject。 |

`closePanel(tabs, active, id)` 的纯规则：

```text
移除 id；若 active ≠ id → active 不变，select = null
若关闭 active → 先取移除后原索引处的右邻；若无则取左邻；否则 Chat；select = newActive
```

即 `[Chat,A,B,C]` 关 B → C；关 C → B；只剩面板项被关 → Chat。关闭非活动项不调用 selectPanel。

### 3.1 运行状态与 `isTabRunning(id)`（v0.3.0 起）

数据源（均为 DSH 0.3.0-rc.4 的 Client 服务）：

- `ctx.sessions.list`：`getSnapshot()` 提供 `{ ids, byId, projectionsBySession, … }`；在 `byId` 中找 `retainedBy.mainView > 0` 的行得到当前会话。当前会话为空 → 隐藏。
- `ctx.uiSession.sessionStatus`：`getSnapshot()` 是 `ReadonlyMap<sessionId, SessionStatus>`；每个状态含 `running: boolean | undefined`、`pendingInteraction`、`completionUnread`、`completionFailed`。
- 当前会话及子项状态的 `running` 值按 `SessionStatus.running ?? summary.running === true` 解析（仅 undefined 时用摘要回退；显式 `false` 覆盖过期摘要 `true`）。值为 undefined/缺失按 false。
- 子智能体：对当前会话的 `sessions.list.getSnapshot().projectionsBySession[parentId].values.subagentCatalog` 做前序递归遍历（与 DSH 原生 `subagentActivities` 的树范围一致），维护含当前根 id 的 `visited` 集合防环。对每个未访问条目：`mode === 'external'` 的外部别名不触发、也不向下递归；其他条目用同样的 running 规则；若摘要 `formatStatus === 'migration-required'` 或该子项的 `projectionsBySession[id].state === 'migration-required'`，不在该分支向下递归。当前会话本体或任一可到达的内部后代运行 → true；不统计其他会话。
- **冷加载边界**：DSH 的 `UiSessionStatus.reconcileStatus` 只用 `list.ids` 建立 running 初值，并明确说明 catalog/retained fallback 子项行不建立 Host running 状态；子项摘要的 running 可能由未保留 scope 合成 false。当前主会话有可靠 list/status 基线；若刷新后只有某个未保留的子项仍在跑、且 Host 尚未发送其 running 状态事件，指示可能暂不显示，直到状态事件/重新同步到达。本实现与 DSH 原生子智能体列表使用相同优先级，不自行猜测或 DOM 轮询弥补该宿主边界。
- `pendingInteraction`、`completionUnread`、`completionFailed`、历史完成轮次、已停止状态本身都不触发旋转；只有 running true 触发。未知/缺服务/读取异常安全回退 false。

运行时行为：

1. 构造时读初始值；`start()` 订阅 `sessions.list` 与 `uiSession.sessionStatus`，立即重算并在变化时 emit。`stop()` 退订、清私有标志；卸载后状态事件不再 emit。
2. `isTabRunning(id)` 仅对 `conversation` 返回内部布尔值；其他 panel id 始终 false。DSH 当前只对会话暴露 running；不臆测第三方全局面板内部任务。
3. 只有活动布尔值改变才 emit/revision+1；tabs、active、关闭栈、localStorage 均不变。无新增网络、遥测、Host 调用或存储键。
4. 当用户切换当前会话、当前会话主任务完成/停止/重新开始、任一可达子智能体开始/结束时，已订阅视图自动重绘；Chat 在后台（其他标签 active）仍显示，因为指示跟随 Chat 所代表的当前会话而非当前活动标签。

### 3.2 + 菜单的新建终端 / 新建浏览器（v0.3.0 之后；工作树未发布）

设计来源为经用户纠正后的 [05 提案页](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3)：动作仍是 DSH 原生的终端/浏览器，但新标签必须出现在**中间内容区顶部的标签栏**并占中间内容区，不打开右侧栏，也不为显示它切换回 Chat。本文以纠正后的契约为准。

- **发现**：仅当 `ctx.sidebarRightTabs.get(kind).guide` 存在 `id === 'new'` 且 DSH 的侧栏 tab body 注册可用时，`nativeActions` 才列出该 kind（固定支持 `terminal`、`browser`）。Web profile 默认关闭 Browser guide 时浏览器行隐藏。nativeActions 只发布 kind/keys/aria/hasShellMenu；不写 tabs、关闭历史或存储。
- **快捷键**：从 `ctx.shortcuts.catalog` 按 `terminal.new`/`browser.new` 读取当前有效绑定；订阅 guide 与 catalog 变化。
- **真正的主标签**：`openNativeAction(kind,options)` 通过 `native-tabs.js` 创建唯一 id（`tabw:terminal:N`/`tabw:browser:N`）并读取 `ctx.slots.entriesOfSlot('sidebar.right.pane.tab')` 中 DSH 自己注册的 terminal/browser body。它为这一次性 occurrence 调用 `ctx.slots.register({ name:'main', key:id }, Panel)`，取得 DSH 的 root-scoped keyed 主面板；再加入本插件的 `tabs` 并设 `active=id`，调 `ctx.layout.selectPanel(id)`。因此新标签在**本插件顶部中间标签栏**立即成为 active，并显示在该标签下方的中间内容区。成功 true；缺 body、注册失败或异常 false。已有全局面板标签被保留且不会改选 Chat；只在容量满时按原有规则淘汰最旧可关闭面板。
- **原生 body 复用**：动态主面板的 `Panel` 直接渲染 DSH 已注册的终端/浏览器 body，并给出与 DSH 侧栏槽位等价的 props。终端用 `webTerminals.view(sessionId,id,contentId,undefined,shellPath)` 得到真实 `TerminalView`；提供 `useTabInfo`（本标签 id/AbortSignal/actions）、`useTerminal`（绑定 view.state）、`useTheme`（DSH theme）、`view(key)` 与 `sidebarTerminal` translator。浏览器调用其已注册 body 的 `inject(sessionId, store.actions)` 得到 DSH 的原生 controller，提供 `useBrowserState`（keyed browserState）、`useStore`、`mount/loadUrl/...`、`actions`、`useTabInfo` 与 `sidebarBrowser` translator；优先使用 DSH 渲染器活的 session store，无法取得时用同接口的局部 live store。body 的“新建/取消/打开链接”通过 `tab.actions` 回到宿主，为中间标签新增对应 occurrence。
- **标签与生命周期**：新标签显示本地化「终端」/「浏览器」名称和图标，无「已打开」状态；每次点击独立新增一个中间标签。它和普通标签共用 tabs 顺序、active、切换、拖拽和关闭规则。原生标签是 **live-only**：`persist()` 过滤它们并把 active 按 Chat 保存；初始化不接受存储中的原生 id；`recordClosed`/reopen 忽略它们，所以刷新后不会出现幽灵标签。关闭（×、Delete、中键、批量关闭）或宽限期 prune 移除 occurrence 时：abort 该标签的 signal、`webTerminals.close(...)`（终端）或让原生 controller 释放（浏览器）、注销对应 main 条目；`stop()` 清理全部并恢复被临时包装的服务。终端保留：临时包装 `webTerminals.retainTabs` 把 DSH 原始侧栏 terminal 列表与主标签 terminal 列表合并，避免下一次侧栏布局变化释放主终端的 hold；关闭标签/停用时恢复原始方法。
- **Shell 子菜单**：终端行的独立 `.dsh-tabw-shellToggle`（aria-label=选择 Shell、aria-haspopup=menu、aria-expanded、aria-controls）打开时用新的 AbortController.signal 调 `webTerminals.launchShells(sessionId,signal)`：loading → ready/failed；ready 显示 shell 名（role=menuitemradio、aria-checked、selectedShell ✓）；选择后调用 `selectShell(path)` 并把 shellPath 传给 `view`。failed 显示「Shell 列表加载失败」+ 重试；空列表显示空态；关闭子菜单、picker 或卸载会 abort。Shell 菜单只影响**中间终端标签**的创建参数，不打开侧栏终端。
- **与 picker 的层叠**：有 Reopen 时仍最顶；其下 separator →「新建内容」组（终端主行、Shell 箭头、浏览器行）→ separator → 全局面板行。无 nativeActions 时保持旧顺序/hint。菜单打开聚焦首个 `.dsh-tabw-menuItem`（有 Reopen 即它，否则首个 native 动作，再否则首面板）；↑/↓/Home/End 查询集是 `.dsh-tabw-menuItem, .dsh-tabw-shellToggle`。Shell 子菜单内 ↑/↓/Home/End 循环；第一次 Esc 关闭子菜单并把焦点还给箭头，第二次 Esc 关闭 picker 回 +。点击行 wrapper 空白也触发主点击；箭头/子菜单不冒泡为主点击。主按钮/浏览器 action 或 Shell 选项成功后关闭 picker。**不调用 sidebarRight.openTabFromTarget/openTabIn/openTab，不因原生动作切换 Chat，不向右侧栏添加标签。**
- **错误与边界**：缺 guide/快捷键/可选 webTerminals 时安全降级；main 注册或原生 body 渲染异常由错误边界/localized unavailable 兜底，不影响条栏与 DSH。原生 body 复用依赖 DSH 0.3.0-rc.4 实际内部接口（sidebar.right.pane.tab、`sidebarRightTabs`、`webTerminals`、theme/locale、浏览器 store），需在升级时按兼容性事件回归；DSH Web 默认关闭 Browser guide，原生 Desktop 对增量尚未复测。

## 4. 目录、排序与本地化

### 4.1 目录构建

1. 收集 live main keys（`entriesOfSlot('main')` 的字符串 `options.key`）。
2. 遍历 `sidebar.panellist`：只接纳 `id != conversation`、可见于 live main、尚未收录、id 非空的项；用 `resolveLabel(options.label) || id`；`order` 为数字时保留，否则 0；无可用 label 返回空串/规范回退 id。
3. `panelMetadata` 按 `order` 升序、同 order 按原 sidebar 注册顺序稳定排序；这是 `+` 中全局面板组的显示顺序（原生新建组在 `panelMetadata` 之前单独渲染，不来自目录）。
4. 仅 main 注册、无侧栏条目的 live key 加入 `metadata`，label 用 main 的 label 或 id，图标为通用图标；它们 **MUST NOT** 出现在 `+`。
5. `metadata` 供标签栏标签/图标；未知 id 回退显示 id + 通用图标。

### 4.2 本地化

- 命名空间 `tabWorkspace`，应用注册 zh/en 字典及 locale 元数据；标签、按钮 aria-label/title、菜单项、空态均由 `t(key)` 提供。
- 标签/面板名称跟随 sidebar 注册 thunk 的实时求值；locale 事件会触发视图刷新（`syncRegistry` emits）。
- 新增文案 MUST 同时提供 zh/en；不可把文案写死为仅中文/英文。

## 5. 视图、视觉规格与布局

### 5.1 结构与 z-index

```text
overlay slot
├─ <style> component CSS
├─ .dsh-tabw-bar (fixed, z-index 30, height 36px)
│  ├─ .dsh-tabw-scroll[role=tablist][aria-label=tabsLabel]
│  │  └─ .dsh-tabw-tab[data-dsh-tabw-tab=id][role=presentation]
│  │     ├─ button.dsh-tabw-select[role=tab][aria-selected][aria-busy?][tabIndex]
│  │     │  ├─ .dsh-tabw-icon → 普通图标 | .dsh-tabw-spinner (Chat running)
│  │     │  ├─ .dsh-tabw-label
│  │     │  └─ .dsh-tabw-sr (running 时本地化状态文本)
│  │     └─ button.dsh-tabw-close (非 Chat)
│  └─ .dsh-tabw-actions
│     ├─ button.dsh-tabw-add[aria-haspopup=menu][aria-expanded][aria-controls]
│     └─ .dsh-tabw-picker[role=menu] (open)
└─ .dsh-tabw-contextMenu[role=menu] (open, position fixed, z-index 45)
```

- 图标装饰性 `aria-hidden=true`；动态图标由 `IconBoundary` 包裹，错误时渲染通用图标。运行中 Chat 的 `.dsh-tabw-spinner` 是内联 15×15 SVG（`aria-hidden=true`），状态另由按钮 `aria-busy=true`、title 后缀与 `.dsh-tabw-sr` 表达。
- 运行中 wrapper 带 `data-running=true`；非运行时不写该属性。它不改变 role/tabindex/aria-selected，也不是第六个互斥视觉选中状态。
- 顶层由 `SlotBoundary` 守护：意外渲染错误时只隐藏标签栏，不破坏 DSH。

### 5.2 主内容列占位与定位

- 根 frame：bar 的祖先 `[data-shell-overlay]` 的 parentElement。
- 主内容列：优先 `[data-global-panel]` 的 parentElement；否则在 frame 子节点中找 `grid-column-start:2` 且 `grid-row-start:1` 且不是 overlay 的元素。
- 找到列后加 `data-dsh-tabw-center='true'`，CSS 为 `box-sizing:border-box !important; padding-top:36px !important;`；未找到时不加属性、bar 保持隐藏。
- `useLayoutEffect` 直接 `measure()`：bar `position:fixed`，inline `left=rect.left`、`top=rect.top`、`width=rect.width`、`paddingLeft=max(8, --dsh-frame-leading-clearance || 0)`，置 `data-placed=true` 才可见。
- 监听：frame/center 的 `ResizeObserver`、frame 属性 `data-sidebar-collapsed`/`data-sidebar-drawer`/`data-rightbar-collapsed`/`data-rightbar-fullscreen` 的 MutationObserver、window resize；未找到 frame/column 时 `requestAnimationFrame` + 最多 80×250ms 重试。
- 卸载：取消 rAF/timer、断开观察器、移 window 监听、移除 `data-dsh-tabw-center`、移除 `data-placed`、清 inline placement。

> 这是绑定 DSH 预 1.0 DOM/CSS 的适配层；不更改 DSH 的原生布局树，但 `padding-top !important` 可能被宿主未来内联 padding 竞争，应通过兼容性回归验证。

### 5.3 尺寸、主题与动效（当前实现值）

| 元素 | 规格 |
|---|---|
| bar | height 36px；padding 0 8px（左由测量覆盖为 ≥8px / leading clearance）；背景 `--dsw-alias-bg-base`，文字 `--dsw-alias-label-primary`，下边 `--dsw-alias-border-l2`；固定 z30；`-webkit-app-region: drag`。 |
| tabs scroller | flex；gap 2px；overflow-x auto / y hidden；scrollbar 隐藏；`-webkit-app-region:no-drag`。 |
| 标签容器 | height31；min-width96；max-width210；padding 0 6px 0 10px（Chat 右10）；上圆角8；透明1px边框（无下边）；gap2；背景透明；文本13px。 |
| 文字/图标 | label ellipsis；图标容器16×16（面板图标组件调用14px），Chat 自带 bubble glyph。运行中 Chat 在同一 16×16 图标位改为 15×15 SVG 圆环：r=5.25 的 1.5px 低不透明度轨道 + 1.6px 圆头弧段，颜色 `--dsw-alias-border-selected`（fallback #4c8bf5），不额外增宽。 |
| 运行指示动效 | `.dsh-tabw-spinner`：`transform-origin:50% 50%`，`animation: dsh-tabw-spin 0.85s linear infinite`（旋转到 360°）。只在 running=true 时渲染；完成/停止/未知立即恢复普通 Chat 图标。`prefers-reduced-motion: reduce` 时 animation none（静态环仍表明进行中）。 `title="<label> · 进行中"; aria-busy=true`。 |
| 关闭按钮 | 20×20；radius6；常态 opacity .65（active .85），hover 1 + hover 背景；内边距0。 |
| `+` 按钮 | 28×28；radius7；居中；`aria-expanded` 表达开合。 |
| picker | 绝对定位 top calc(100%+4)，right0；宽280；padding6；radius12；border 1px；max-height `min(440px, calc(100vh - 96px))`；可滚动；阴影 0 12px 32px rgba(0,0,0,.18)+0 2px 6px rgba(0,0,0,.08)。 |
| picker 标题/提示 | heading 12px/600，hint 11px，menu item padding8，图标16，菜单文字13px。 |
| 原生新建组（未发布） | `.dsh-tabw-menuSection` 11px/600、`border-selected` 色；`.dsh-tabw-actionRow` 高32、radius8，hover/focus-within使用现有交互底色；`.dsh-tabw-shortcut` 11px三级文字靠右；终端Shell触发为20×32独立按钮。 |
| 原生主标签与内容（未发布） | 新标签沿用普通标签样式，使用本地化「终端/浏览器」及既有 Terminal/Browser 图标，可关闭；对应 DSH main 面板渲染真实终端/浏览器 body 于36px条下方，body 失败的 `.dsh-tabw-nativeFallback` 居中三级文字 role=alert。 |
| Shell 子菜单（未发布） | 容器 margin 2px 8px 4px、padding4、border1、radius8、layer-2 底色与轻阴影；状态文字11px；每项焦点底色沿用 `interactive-bg-hover`，selected 为600并带强调色✓。 |
| 右键菜单 | fixed z45；min-width200；padding6；radius12；border1；title/label 13px；每项 padding8px 10px；white-space nowrap。 |
| 动效 | 标签 background/color transition 120ms ease；运行环旋转 0.85s linear infinite；`prefers-reduced-motion: reduce` 时标签 transition none、spinner animation none。 |

主题必须使用 DSH alias token（必要时带约定 fallback），不新增硬编码浅色主题色：`bg-base`、`bg-layer-2`、`label-primary/secondary/tertiary`、`border-l2`、`border-selected`、`interactive-bg-hover/active`。Figma「03 · 组件与基础」中的暖纸色板/字阶是设计基准；运行时值以 DSH 当前主题变量为准。

### 5.4 标签状态

Figma 规定五种互斥且可达的视觉状态：`默认 DEFAULT`、`悬停 HOVER`、`激活 ACTIVE`、`固定 PINNED`（Chat）、`拖拽中 DRAGGING`；另有插入目标 `before/after`。v0.3.0 的运行环是附加的 activity 层，不是新的 ARIA 选中状态：Chat 无论 active、hover 或 inactive 都可在运行中替换图标，完成/停止后立刻消失。

| 状态 | 实现映射 |
|---|---|
| default | 透明背景 + secondary 文本；hover 可用。 |
| hover | `interactive-bg-hover` 背景 + primary 文本。 |
| active | `aria-selected=true`、`tabIndex=0`；`bg-layer-2`、primary 文本、`border-l2`、bottom border transparent、底部1px底色阴影。 |
| pinned | 仅 index0 的 Chat；`draggable=false`；无 `.dsh-tabw-close`；`data-pinned=true`。 |
| dragging | 源 `.dsh-tabw-tab[data-dragging=true]` 透明度降低；当前实现 `opacity: .5`。 |
| drop before/after | 目标 `data-drop`，`::before`/`::after` 为 top4/bottom4、宽2px、圆角1px、`border-selected`（fallback #4c8bf5）的插入线；before 左 -2px，after 右 -2px。 |

## 6. 交互规范

### 6.1 指针与关闭

| 触发 | 行为 |
|---|---|
| 左键点面板标签（非 active） | `chooseTab(id)` → 宿主切换；不直接重排。 |
| 左键点 active 标签 | 无操作（不重复 selectPanel）。 |
| 左键点 × | 关闭该面板；事件不冒泡到标签；焦点随后落到新 active 的 tab button。 |
| 中键（`auxclick.button=1`）在面板标签 | `preventDefault` 并关闭；Chat 无效；焦点交接同上。 |
| Delete / Backspace on focused panel tab | `preventDefault` 并关闭；Chat 无删除行为；焦点交接同上。 |
| 右键面板或 Chat 容器 | 打开上下文菜单并聚焦首个适用动作；同时关闭 picker。 |

**关闭后的焦点契约（v0.2.2）**：动作导致 revision 变化时记录 `runtime.getSnapshot().active`；React commit 后按 `data-dsh-tabw-tab=active` 找 tab button 并 `.focus()`。菜单 Escape 直接把焦点还给触发标签。

### 6.2 上下文菜单

适用项按以下规则计算，不适用的项不渲染（不是 disabled）：

| 动作 | 显示条件 | 效果 |
|---|---|---|
| 关闭标签页 / Close tab | 目标非 Chat | 关闭目标；焦点到新 active。 |
| 关闭其他标签页 / Close others | 存在除 Chat、目标外的其他可关闭项 | 保留 Chat+目标；目标成为 active；焦点到新 active（目标）。 |
| 关闭右侧标签页 / Close tabs to the right | 目标非 Chat 且右侧还有标签 | 关闭后缀；若 active 被关则回到目标；焦点到 active。 |
| 重新打开关闭的标签页 / Reopen closed tab | `hasClosedTab()` 为 true（适用于任意标签菜单，包括 Chat） | LIFO 恢复并激活；焦点到恢复项。 |

- Chat 没有 Close / Close to right；有可关闭的 others 时可 Close others；有历史时可 Reopen。
- 菜单项：`role=menu` + `aria-label=tabMenuLabel`，项为 `role=menuitem`；`↑/↓` 循环、Home/End 首尾，Esc 关闭；`window blur`、菜单外 `pointerdown` 也关闭。
- 打开位置：右键鼠标事件取 `clientX/clientY`；键盘触发（button≠2 且坐标0,0）锚定 `rect.left+8, rect.bottom+4`；再夹在 `x ∈ [8, max(8, innerWidth-232)]`、`y ∈ [8, max(8, innerHeight-188)]`。常量 232/188 是当前菜单边界估算值，不是测量值。

### 6.3 `+` 选择器

- 点 `+` 切换开合；打开时关闭上下文菜单；反之右键/拖动也关闭 picker。
- 顺序：`hasClosedTab` 时先是「重新打开关闭的标签页」+ separator；接着是「新建内容」组（仅当 `nativeActions` 有项：新建终端 [Shell 触发] → 新建浏览器）；有全局面板行时再 separator；最后 `panelMetadata` 按 sidebar 原顺序。每面板行：图标 + 本地化 label；若已在 tabs 显示 `已打开/Open`，点击仍可调用 chooseTab 但不会新增。
- 原生动作行的 label 为「新建终端 / 新建浏览器」；没有 `已打开` 状态，`aria-current` 不设置。空态只在没有面板行且没有原生动作时显示；有原生动作但无面板时不塞入无意义空态。
- 打开后聚焦首个 `.dsh-tabw-menuItem`（有历史时即重开行，否则首 native 动作，再否则首面板行）；`↑/↓/Home/End` 的集合含主菜单项与 `.dsh-tabw-shellToggle`；Esc 由 document capture 处理：若 Shell 子菜单开着先只关它并把焦点还给箭头，否则关闭 picker 并回 `+`；`pointerdown` 在 actions 外时关闭。`aria-haspopup=menu`、`aria-expanded`、打开时 `aria-controls=dsh-tabw-picker`。菜单容器 id=`dsh-tabw-picker`、`role=menu`、`aria-label=pickerHeading`。
- 原生终端行的主按钮与 Shell 箭头是独立可聚焦控件；wrapper 空白区域也可触发主点击但不会与箭头/子菜单点击重复。主按钮/浏览器 action 点击成功时关闭 picker 并调用 §3.2 的 native 动作；失败时不关闭以便重试。成功动作会立即在顶部中间标签栏新增并激活对应的「终端/浏览器」标签，并在中间内容区显示 DSH 原生界面；不打开右侧栏、不切回 Chat，不丢已有标签。原生标签 live-only：不写持久化，不进重开历史；关闭它按普通标签选择邻项并清理资源。
- Shell 子菜单是 `+` picker 内的独立 `role=menu`；其 `↑/↓/Home/End` 只在自己选项里循环，打开时由 DSH 的 `selectedShell`（或首个可用项/Retry）接焦点；加载/失败/空态与请求取消见 §3.2。
- **已知焦点缺口（截至 v0.3.0）**：点击面板行或重开行只 `setPickerOpen(false)` 并触发切换/恢复，没有安排选择后的焦点交接。focus 原在 `role=menuitem` 上，菜单卸载后 `document.activeElement` 通常变为 `document.body`（jsdom 复现）；仅 Esc 路径明确回到 `+`。因此“选择后是否/何时聚焦新 active 标签或回到 `+`”是下一补丁待修项，PRD G5/FR-10 未完全达成。

### 6.4 拖拽排序

1. 仅非 pinned 标签 `draggable=true`；`dragstart` 记录 `draggingId=id`，设置 `dataTransfer.effectAllowed='move'` 与 `text/plain=id`；同时关闭 picker/menu。Chat 的 dragstart `preventDefault`。
2. `dragover` 在存在 dragging 且目标不同：`preventDefault`；`dropEffect='move'`；`after = 目标非 Chat 且 clientX > rect.left + rect.width/2`。与当前 `{id,after}` 不同才更新 `dropTarget`。
3. `drop`：重新按当前 rect 计算 after；仅当有 dragging 且目标不是自己；清 transient 状态并 `reorderTab(movingId,targetId,after)`。
4. `dragend`：无论成功/取消/离开都清 `draggingId` 与 `dropTarget`。
5. 纯 `reorderTabs`：忽略 Chat/未知源/自己/无效 target；先移除源，再在目标剩余索引前/后插入；target Chat 或 null 分别插入 index1 或末尾；Chat 永不离开 index0；活动项不变。
6. 顺序每次有效 drop 立即持久化；无可视变化不改状态。

边界：当前是桌面 HTML5 drag，不支持触屏重排、键盘重排、拖到滚动区边缘自动滚动；这些不满足时可留作 v0.3+ 需求，不应当作已实现。

### 6.5 键盘与焦点

| 上下文 | 按键 | 行为 |
|---|---|---|
| tablist tab button | ← / → | 在当前 tabs 中循环前/后移动；焦点与选中一起走（`chooseTab` → focus 目标按钮）。 |
| tab button | Home / End | 第一个 / 最后一个标签（Chat / 最右）。 |
| focused non-Chat tab | Delete / Backspace | 关闭并交接焦点到新 active；Chat 无动作。 |
| button 自然 Tab | Tab / Shift+Tab | roving tabindex：仅 active 的 `tab button` tabindex=0；进入栏后从一个活动入口开始。active 的关闭按钮也可 Tab 聚焦。 |
| picker / context menu | ↑/↓ 或 Home / End | 项间循环/首尾移动；焦点不移动到菜单外。 |
| picker Esc | Esc | 关闭，焦点回 `+`。 |
| Shell 子菜单开启时 Esc | Esc | 先关闭子菜单，焦点回 Shell 箭头；再按一次关闭 picker 并回 `+`。 |
| Shell 子菜单 | ↑/↓/Home/End | 在 shell 选项与 Retry 间循环/首尾移动。 |
| context menu Esc | Esc | 关闭，焦点回触发标签（v0.2.2）。 |

当前不提供全局快捷键（例如 Ctrl+Tab），也不把方向键反向映射到 RTL；属于后续设计。

### 6.6 布局响应与溢出

- 标签多时 scroller 横向滚动，`+` actions 不被挤掉；切换 active 时将活动标签滚入可视区（只读 rect 调整 `scrollLeft`）。
- 右侧栏开/关、左侧 sidebar 折叠、全屏、窗口 resize 通过 ResizeObserver/MutationObserver 触发重测，bar 始终贴住主列，不覆盖侧栏。
- 当前活动标签自动滚入 effect 依赖 active 与 tabs.length；**仅重排且 active 不变时不会重新触发**，若活动标签被移出视口可能保持隐藏，列作已知小缺口。

## 7. 无障碍语义

| 元素 | 语义 |
|---|---|
| 标签滚动区 | `role=tablist` + `aria-label=内容区标签页/Content tabs`。 |
| 标签选择按钮 | `role=tab`、`aria-selected`、roving `tabIndex`（active0 其他-1）；可见文本图标装饰隐藏；running 时 `aria-busy=true`、title 为 `<label> · 进行中/Running`，非运行时这些状态属性省略。 |
| 运行状态文本 | running 时 `.dsh-tabw-sr` 提供「进行中/Running」（视觉隐藏但读屏可读），同时 `aria-busy` 表达忙碌；图标本身 `aria-hidden=true`。停止/完成后两者移除。 |
| 关闭按钮 | 原生 button、`aria-label=关闭标签页: <label>`、`title=关闭标签页`；Chat 不渲染；active 才 tabindex0。 |
| `+` | 原生 button、`aria-label`/`title`；`aria-haspopup=menu`、`aria-expanded`、`aria-controls`。 |
| picker | `role=menu` + `aria-label`，项 `role=menuitem`，分隔 `role=separator`；已打开 state 是视觉文字，不作为唯一的 aria 状态。原生组为 `role=group` 并被 section label 命名；Shell 触发 `aria-haspopup=menu`/`aria-expanded`/`aria-controls`；`aria-keyshortcuts` 取 DSH 的有效 aria。 |
| Shell 子菜单 | `role=menu` + `aria-label=选择 Shell`；shell 选项 `role=menuitemradio` + `aria-checked`；失败状态 `role=alert`；loading/empty `role=status`。 |
| context menu | `role=menu` + `aria-label=标签页操作`，项 `role=menuitem`，`data-dsh-tabw-action` 便于稳定测试。 |
| 焦点样式 | `:focus-visible` outline 2px `border-selected`，标签内 offset -2，close -1，菜单项背景高亮。 |

状态：17 项 React/jsdom 测试守护键盘/焦点、运行指示的图标/aria/状态文本/非活动 Chat/完成隐藏、子智能体运行与减少动效 CSS，以及 + 原生动作、快捷键、Shell 子菜单与 Esc 分层；**仍未覆盖从 `+` 选择面板/重开后的旧焦点断点**，也未用真实读屏器读 aria-busy/aria-keyshortcuts。仍需屏幕阅读器、高对比、触控/缩放的独立人工验收，本规范不声明已取得 WCAG 认证。

## 8. 错误、安全与隐私

- 订阅 helper 捕获异常并返回 no-op disposer；storage `getItem/setItem` 异常吞掉并保底。
- `resolveLabel` 对 thunk 求值并捕获抛错；icon boundary 单独兜底；未知面板 id 用 id + 通用图标。
- 不发起网络请求、无遥测、无新增会话内容/凭据/文件访问；本地只保存 `localStorage['dsh.tabworkspace.v1']` 的 JSON `{ tabs, active }`（面板 id/顺序/活动 id），不保存 URL、会话内容或其他键。
- 运行指示只读 Client 内存中的 `sessions.list` 与 `uiSession.sessionStatus` 快照（当前会话身份、running 布尔、可达子智能体目录的 id/mode/状态）；不读取消息正文、不写标签存储、不调用 Host 工具，不增加数据面。
- 原生新建动作只读 DSH 的 tab guide、有效快捷键、原生 body 的 controller/theme/locale 数据、shell 列表和当前会话；动态注册一个临时 main 面板并通过 DSH 自己的终端/浏览器服务创建和管理内容。不自行实现终端仿真或浏览器引擎，不新增网络请求、持久化键或遥测，不读取消息内容。原生标签不进入 localStorage（保存时过滤）。
- 安全报告走 [SECURITY.md](../SECURITY.md) 的 GitHub 私密咨询；依赖保持最小化：运行时只有宿主模块表提供的 React；构建使用 esbuild，UI 测试使用 React 18 与 jsdom，都是不进入发布运行包的 devDependencies。

## 9. 视觉/行为验收清单（可由测试或人工执行）

| ID | Given / 操作 | 期望 | 自动化证据 |
|---|---|---|---|
| AC-01 | 全新挂载 | 只有 Chat；无 close；中心列标记/bar placed；卸载后标记清除。 | view.test UI-1 |
| AC-02 | 在侧栏点两个不同面板 | tabs append 并 active 跟随；不重复；aria-selected/持久化更新。 | controller + UI |
| AC-03 | 关闭 active 中间/最后/唯一面板 | 右邻/左邻/Chat；关闭 inactive 不改 active。 | state + controller |
| AC-04 | 点 `+`、↑/↓、选择面板、Esc | 全局面板排序=sidebar 原顺序（native 组位于其前）；已打开标「已打开」；Esc focus `+`。**选择后的焦点未达成：见 §10 已知缺口，现有 UI-2 未断言该路径。** | UI-2（部分）；native 组顺序由 UI-53/54 |
| AC-05 | active 面板上 Delete/中键/×/菜单关闭 | 新 active 正确且焦点在其 tab button；Chat 无效。 | UI-3/4/5 |
| AC-06 | 右键非 active 面板，Esc；再使用动作 | 菜单只含适用项；Esc 回触发 tab；动作后焦点 current active。 | UI-5 |
| AC-07 | 键盘(如 Shift+F10/ContextMenu 键)打开右键菜单 | 菜单定位在触发标签旁而非左上角。 | UI-6 |
| AC-08 | 拖活跃面板到最后/前一个标签中线前/后 | before/after 线正确；顺序/持久化更新；Chat 首位，active 不变。 | state + controller + UI-7 + DSH Web 手测 |
| AC-09 | 关面板 X 后从 `+` 重开；反复关/手动开 | 最近关先恢复并激活；手动重开清历史；25 栈不被垃圾占满。 | controller |
| AC-10 | 打开 45 个不同 id；在满额重开 | 内存与存储均40、Chat第一、新 active保留、最旧面板回关闭历史。 | state + controller |
| AC-11 | 持久化刷新（有 main 注册、宿主启动 Chat） | 打开集合/顺序/上次 active 恢复；不存在项宽限后清理。 | controller + UI-8 + DSH Web 手测 |
| AC-12 | Node 20/22/24 + CI | 60 项测试通过；`client.js` 与源一致；npm pack dry-run 成功。 | verify/CI：14 state + 23 controller + 4 layout + 2 bundle + 17 view |
| AC-13 | 当前会话 running true → false；仅 completionUnread/Failed/pendingInteraction 或 unknown；切到另一 running/idle 会话；父/子 idle 但直接或更深层的可到达子智能体 running→false；external/迁移阻塞分支/环；Chat active/inactive | running true 时仅 Chat 出现 `.dsh-tabw-spinner`/`data-running`/`aria-busy`，后台 Chat 保留；递归后代算运行，external 与带环 catalog 安全忽略，停止/完成/未知/其他会话不转；显式 false 覆盖 stale summary；无持久化或 tab 顺序改动。UI CSS 含 keyframes、无限线性旋转及 reduced-motion animation none。 | controller 运行状态4项 + view UI-running 2项；真实 DSH Web 0.3.0 idle 加载另见 VERIFICATION |
| AC-14 | DSH sidebar 暴露 terminal/browser guide 且原生 body 可用；`+` 打开；用主行、Shell 箭头→选择 bash、Escape、注册/快捷键变化；在全局面板标签触发；关闭并刷新 | 顶部中间标签栏立即出现并激活「终端/浏览器」真实主标签，中间内容区显示对应 DSH 原生 body（不是右侧栏）；可独立新建多个；关闭注销 main 并清理/保留正确终端；live-only 标签不写持久化、放宽限期 prune 不进关闭历史，刷新无幽灵；全局面板 active 时新标签追加不切回 Chat；loading/failed/Retry/abort 与快捷键降级保持。 | controller native 3项（其中新增 live-only reload）+ view 原生/Shell 测试；真实 DSH Web 0.3.0-rc.4 Chromium 实测见 VERIFICATION |

## 10. 设计—实现差异登记（截至 v0.3.0 + 未发布增量）

> Figma 的原快照标注的是已实现的 v0.2.0 行为，设计日期 2026.12；[05 提案页](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=4-3) 已确认并进入未发布实现，随后按用户反馈将终端/浏览器标签修正为在中间标签栏打开（同页修订版）。以下差异不阻止当前发布，但下一轮设计/实现同步时应消除或正式接受。

| 项目 | Figma 标注 / 设计意图 | v0.3.0 实现 | 处置建议 |
|---|---|---|---|
| 拖拽源透明度 | 45% | CSS `opacity: 0.5`（50%） | 产品/设计确认目标值；若以设计为准可改为 45%，同步快照测试/视觉验收。 |
| 交付卡片测试数 | 31 tests（13 state +12 controller+4 layout+2 bundle），0.2.0 快照 | 49 tests（14 state +19 controller +4 layout +2 bundle +10 view；UI 用 React/jsdom） | 更新 Figma 交付页数字或注明当前版本以 VERIFICATION.md 为准。 |
| 设计版本徽章 | v0.2.0 · Public preview | npm latest v0.3.0 | 用版本化说明保持历史稿；设计更新时重发或补变更页。 |
| 键盘 Esc 焦点 | 设计规格要求回触发按钮 | v0.2.0 仅 picker 满足；v0.2.2 起 picker/context 的 Esc 均满足，关闭后的焦点交接补齐 | Escape 路径已对齐，保留自动化回归；选择后的焦点另见下一行。 |
| `+` 选择后的焦点 | 键盘使用者应能从菜单继续，不无故回到页面起点；PRD G5 “清楚焦点去向” | 选择面板或重开后面板项卸载，未安排 focus，activeElement 回退 `document.body`；关闭/取消/菜单内导航正常 | **截至 v0.3.0 的已知缺口**：下一补丁把新 active 标签（或适当回退 `+`）作为焦点目标，并新增 UI 测试。 |
| 运行中指示器 | v0.2.0 设计快照不含运行指示 | v0.3.0 新增：当前会话或其目录树中可到达的子智能体 running 时 Chat 图标位旋转/静态环、aria-busy、完成/停止隐藏、后台 Chat 仍显示 | 属设计快照之后的产品增量；PRD G6/FR-15 与 SPEC §3.1/§5/§7 为当前契约，Figma 下次同步补画，不把旧快照当缺漏。 |
| 第三方全局面板活动 | 无相关设计/宿主信号 | 只有固定 Chat 可运行指示；不推断插件、自动化任务等全局页面内部是否在忙 | DSH 若未来公开通用 panel activity，再单独做适配；当前只显示来自会话状态表的真实事实。 |
| 容量上限淘汰 | 设计稿未规定 >40 的边界行为 | v0.2.2 运行时执行 40 上限，满额淘汰最旧可关闭面板并入历史 | 视为 v0.2.2 可靠性增量，补进设计/PRD 更新时说明。 |
| 键盘/触控重排 | 设计稿只展示鼠标拖拽 | 仅 HTML5 drag；无键盘/触屏替代、无边缘自动滚动 | 无障碍与触屏用户尚未获得排序能力；列入后续迭代。 |
| 多窗口/窗口外持久化 | 设计说明仅当前运行内存与本地存储 | 关闭历史不持久化；多窗口后写覆盖；无 storage 同步 | 保持为公开限制；若需求提升再做状态合并。 |
| 真正保活 | 不在范围 | 切换仍用 DSH 原生挂载 | 保持文档边界，避免被解读为完整浏览器会话管理器。 |

## 11. 未来扩展接口（非当前承诺）

- 若 DSH 暴露稳定的面板布局/宽度事件，可替代对 `data-global-panel`、grid-column 与 `--dsh-frame-leading-clearance` 的 DOM 适配。
- 若 DSH keyed main 支持多实例/会话级挂载，才可实现每会话标签与真正 keep-alive；需要独立 PRD/SPEC 修订。
- 标签 Overflow 菜单/搜索、全局快捷键、键盘与触控重排、可配置持久化关闭历史、`storage` 事件多窗口协商，均为后续研究/体验补强项。
- 如果 DSH 未来为第三方全局面板提供通用的 activity 状态，可在当前 `isTabRunning(id)` 查询之上扩展；当前不通过 DOM 轮询推断，也不声称已支持。
- 任何新增功能必须继续保持：零遥测（或单独立项）、DSH 原面板所有权不变、客户端失败软着陆、发版 provenance 可追溯。
