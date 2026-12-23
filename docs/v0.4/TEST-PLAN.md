# 测试计划 — v0.4 左侧上下文标签工作区

| 项目 | 内容 |
|---|---|
| 状态 | 原测试计划（2026-12-21）；已实现与实跑证据见 [VERIFICATION.md](../VERIFICATION.md)。下文是验收设计，不代表全部用例已实现或已执行 |
| 对象 | [SPEC](SPEC.md) 的 v0.4 契约、[PRD](PRD.md) 的 P0 需求与升级承诺（含 2026-12-23 合并的 handoff） |
| 基线 | 2026-12-23 合并候选 `npm run verify` **74/74**：原 54 项上下文/controller/view/bundle/layout 测试 + 18 项迁移 handoff 测试 + 2 项合并后 UI 集成测试；证据见 VERIFICATION |
| 结果记录 | 实际命令、版本、日期、环境、证据与局限写入 [VERIFICATION.md](../VERIFICATION.md) / [COMPATIBILITY.md](../COMPATIBILITY.md)；本文件保留计划，不宣称所有计划用例都已通过 |

## 1. 目标与原则

1. 证明**上下文纯净与布局归属**：左侧切换只显示当前上下文自己的标签；`+` 新增属于当前上下文且切回保留。
2. 证明**视觉与交互契约**：最终 Figma 06 的 DSH 原生会话头部 + 只在 PTC 后新增；次级导航无「对话」；键盘/焦点/无障碍成立。
3. 证明**升级韧性**：在认证 DSH 范围内真机通过；未知/缺失/变更的宿主接口 fail-open，不破坏 DSH 或数据；范围外由 DSH 安全拒绝。
4. **不把 mock 当真实**：纯 Node/React-jsdom 是快速反馈；每个认证 DSH 版本必须另有隔离 profile 真机安装/交互证据。

严重度建议：S0 = 数据丢失/凭据泄漏/DSH 无法使用；S1 = 认证宿主上 P0 需求失败、错误上下文/残留进程；S2 = 非核心退化；S3 = 外观/文案。S0/S1 阻断发布。

## 2. 测试层次与环境

| 层次 | 技术 | 用途 / 限制 |
|---|---|---|
| L1 纯状态 | Node test，无 React/DOM/DSH | 快、穷举边界/序列；不证明真实渲染或宿主调用 |
| L2 适配器/控制器 | Node + 版本化 fake HostPort（正常/缺能力/抛错/延迟/改名） | 证明编排、回滚、清理、来源路由；fixture 必须来自 Phase 0 的真实契约记录，注意 mock 漂移 |
| L3 视图交互 | 构建后的 client + React 18 + jsdom（沿用现有 view harness 思路，重写为 v0.4 语义） | 证明 DOM 状态/键盘/ARIA；不证明真宿主像素/真实原生 body |
| L4 静态/包检查 | 源码边界扫描 + `npm run build/check` + `npm pack --dry-run --json` | 证明产物一致、无私有访问散落、无 wrapper 宿主方法、无新增网络依赖 |
| L5 真机冒烟 | 隔离 DSH Web Chromium（macOS），随后 DSH Desktop macOS；chromium + driver owned | 唯一能证明真实 DSH 外观、原生终端/浏览器、升级体验的层次 |
| L6 升级/兼容矩阵 | 隔离 home/profile 的旧版→候选升级、全新安装、跨版本契约证据 | 发布前硬门槛；需可重现的安装来源/脚本或人工记录 |

**环境纪律**：使用新的临时 `DSH_HOME`/profile，链接或安装候选 tarball，记录插件 artifact hash；不操作用户真实 profile/数据。DSH Web 用随机 127.0.0.1 端口，测试前记录实际 DSH 版本；禁止将未执行的「预期」写入通过记录。

## 3. 用例矩阵

### 3.1 L1 纯上下文状态（`T-STATE-*`）

| ID | 场景 / 断言 | 对应 |
|---|---|---|
| T-STATE-01 | 新建上下文默认 `children=[]`、`active=base`；根隐式存在，不计入 children。 | SPEC §3–4 |
| T-STATE-02 | 上下文键类型/非法字符/超长/非字符串被拒绝或清洗；ids 当作不透明数据，不执行。 | AC-11,14 |
| T-STATE-03 | 切 A→B→A 恢复 A 的 children/active；B 独立；切换本身不删除/修改 children。 | AC-04,05 |
| T-STATE-04 | 同上下文再次左侧激活→base；active 指向无效 child 时归一到 base。 | SPEC §4.2 |
| T-STATE-05 | 加 panel 子标签到 A 不影响 B；同一上下文重复同 panel 不重复添加；不同上下文可各有同名 panel。 | AC-05,06 |
| T-STATE-06 | 多个 terminal/browser 每次唯一；添加/关闭/重开/重排/批量关闭只作用当前上下文，根永在 index0。 | AC-07,08 |
| T-STATE-07 | 关闭 active 子标签按右邻→左邻→base；关闭 inactive 不改 active；批量关闭与 closedStack 只含本上下文；重开去重/最近优先/LIFO 边界 25。 | AC-07,08 |
| T-STATE-08 | 容量：达到 12 子标签/6 native 后新增被拒但不淘汰已有；达到 64 持久化上下文时 LRU 丢非活动且无存活 native 的最旧状态，不丢 live native。 | AC-13 |
| T-STATE-09 | 序列化白名单：只写 schema/lastContext/contexts/panel tabs/active；native、标题文本、URL、消息绝不落盘；active 为 native/base→序列化 `"base"`。 | AC-14 |
| T-STATE-10 | 损坏 JSON / null /数组 / 原型污染键 / 未知 schema / 未来 schema / 错类型 id / 重复/无效 active 均安全回退；不抛出、不覆盖未来/损坏数据直到正常保存。 | AC-10,11 |
| T-STATE-11 | v0.3 `dsh.tabworkspace.v1` 只读守护：全程不读不写不改；新键独立；存储抛错/quota 时内存模型仍可用。 | AC-10,11 |
| T-STATE-12 | 伪随机操作序列（至少 1000 步）：始终满足「每个 context 固定 base + 不重复 id + active 有效 + children≤12 + 不串上下文」不变式。 | SPEC §1 |

### 3.2 L2 HostPort/控制器（`T-HOST-*`）

| ID | 场景 / 断言 | 对应 |
|---|---|---|
| T-HOST-01 | `probe()` 核心能力齐全→启动；逐个移除核心端口→`safeMode`，零 UI 注册、零宿主 select、零写入，不抛错。 | AC-15 |
| T-HOST-02 | 左侧不同上下文→切上下文；左侧同上下文→base；插件 `+`/tab 自身发起→只改当前上下文 active，不切上下文。 | AC-02–06 |
| T-HOST-03 | 左侧点击一个与当前子标签内容相同的面板：必须被分类为 left-nav 切上下文，而插件点击该子标签是内部激活；fake host 提供来源信号，验证无混淆。 | AC-06 |
| T-HOST-04 | 添加子标签的 HostPort 失败（抛错/返回 null/拒绝显示）→ 回滚 active/children，无幽灵注册；原本布局不变。 | AC-03,11 |
| T-HOST-05 | 异步乱序/迟到：A 上下文发起创建，在完成前切到 B 或停用→结果被 dispose，不挂 B/不留活跃回调；旧回调不能覆盖新 active。 | AC-03,15 |
| T-HOST-06 | 宿主自身事件回声：插件 select 引起的宿主变化不被当作 left-nav；反复 select 不造成循环/无限 emit；外部非左侧变化按 SPEC §4.4 归一。 | AC-02,15 |
| T-HOST-07 | 可选能力逐项缺失（browser、terminal、Shell、theme、locale、订阅）→ 只隐藏/降级该功能，核心可用；能力在运行时变没→后续调用安全失败。 | AC-15 |
| T-HOST-08 | 原生终端/浏览器生命周期：新建/切换上下文保持同一实例存活；关闭/批量关闭/停用/卸载恰好 dispose 一次；不会误杀其它上下文；不支持 live keepalive→动作不显示/禁用而非泄漏。 | AC-09,17 |
| T-HOST-09 | 安全边界静态/行为断言：fake host 的 `retainTabs` 等共享方法保持原始引用未被替换；除 `src/host/` 和入口绑定外无直接 `ctx.slots` 等访问；无 `_scopes`/`_host()/storeOf` 业务引用。 | AC-18 |
| T-HOST-10 | 至少两代契约假宿主（当前认证 + 模拟下一形态的改名字段/迟到注入/缺方法）运行同一 P0 控制器场景；不存在按 DSH version 字符串分支的适配逻辑。 | AC-15,16 |
| T-HOST-11 | 停用/重新启用：所有监听/定时器/abort 控制器/订阅/动态注册数量回到基线；列表组件卸载无 setState after unmount；重新 apply 可启动。 | AC-17 |
| T-HOST-12 | 清理/释放故障（dispose 抛错）不阻塞其它清理，不冒泡；诊断只记 reason code，不含标题/URL/终端输出。 | AC-14,15,17 |

### 3.3 L3 React DOM / jsdom（`T-VIEW-*`）

| ID | 场景 / 断言 | 对应 |
|---|---|---|
| T-VIEW-01 | 真实 `client.js` 在构建的 harness 挂载；首屏当前上下文仅根、子标签与 `+`，没有其它上下文的标签。 | AC-01,02 |
| T-VIEW-02 | 左侧切插件→只剩插件根+`+`；切回会话→会话头部恢复；假 DOM 中不出现泄漏的旧标签/重复标题。 | AC-01,02,04 |
| T-VIEW-03 | 会话上下文 DOM 顺序断言：原生标题/PTC/`+`/右侧工具；`+` 在 PTC 之后且在工具之前；次级导航为 轨迹/上下文/编队/统计/… 且**没有「对话」**及仅属于它的下划线；正文无重复标题。 | AC-01 |
| T-VIEW-04 | `+` 菜单顺序/分组/aria；本上下文 re-open；已打开面板标记已打开且点击只激活；无能力的终端/浏览器隐藏；Shell 子菜单 loading/ready/failed/empty 路径。 | AC-03,08 |
| T-VIEW-05 | 在插件上下文 `+`→新建终端→标签与视图 active；切 GitHub、切回插件→标签组恢复且终端仍 active；新子标签不替换已存在标签。 | AC-03,04 |
| T-VIEW-06 | 多个上下文分别加子标签，DOM 永不出现非当前上下文 tab；切回恢复顺序与 active。 | AC-05 |
| T-VIEW-07 | `+` 添加 Github 后左侧保持插件，再点左侧 Github→只显示 Github 根；同名两态不合并（view 层配合 fake host）。 | AC-06 |
| T-VIEW-08 | 关闭子标签（×/中键/Delete/Backspace/右键）、批量、重开、拖拽重排：根不关闭/不动；活动项选择规则；顺序持久化；焦点转移不落 body。 | AC-07,08,12 |
| T-VIEW-09 | 键盘：role=tablist/tab、aria-selected、roving tabindex，←/→/Home/End/Delete/Backspace；菜单 ↑/↓/Home/End/Esc；焦点可见；根不可关闭。 | AC-12 |
| T-VIEW-10 | 中英切换与长标题/缺 icon/窄宽度：名称/aria 本地化、tooltip/aria-label 完整、`+` 始终可见；CSS 只用主题 token/prefix、含 reduced-motion 规则。 | AC-12,14 |
| T-VIEW-11 | 原生 body 渲染抛错/拒绝/缺 store→React 错误边界显示本地化短错误与关闭/重试入口，条栏与其它标签仍可用；不冒泡根。 | AC-11,15 |
| T-VIEW-12 | 载入的存储有未来 schema/坏 shape→只呈现根/合法布局；不向 localStorage 写回垃圾；交互后正常覆盖为合法 schema 1。 | AC-10,11 |

### 3.4 L4 静态、包与性能/隐私（`T-QUAL-*`）

| ID | 检查 / 断言 | 对应 |
|---|---|---|
| T-QUAL-01 | `npm run verify` 通过；生成的 `client.js` 与源码一致；`npm pack --dry-run --json` 文件清单/size 记录到 VERIFICATION（实现后再填真实值）。 | FR-15, NFR |
| T-QUAL-02 | 静态扫描：业务层无 DSH 私有字段；无宿主方法赋值（如 `retainTabs =`/`defineProperty` 到宿主对象）；无网络 API（fetch/XHR/WebSocket/sendBeacon/插件 telemetry）；无新增运行时依赖。 | AC-14,18 |
| T-QUAL-03 | 隐私存储快照：只允许 schema/lastContext/context ids/panel tab ids/active；不包含标题/消息/URL/终端输出。 | AC-14 |
| T-QUAL-04 | 性能：记录冷启动插件开销，切上下文的主线程长任务/延迟；目标单次阻塞<50 ms、p95 切换<16 ms（在实现后以基线确认是否合理，未测不得写达标）。 | NFR 性能 |
| T-QUAL-05 | 资源：重复 100 次切换上下文不增加监听/定时器/原生实例；存活 native ≤ 6；每上下文子标签 ≤ 12；无轮询 interval。 | AC-13 |
| T-QUAL-06 | 无障碍人工：VoiceOver + 键盘走完 P0 场景；检查 live region 不重复轰炸；真实终端输入焦点不被抢。 | AC-12 |
| T-QUAL-07 | 主题/宽度走查：亮/暗主题、1260 宽桌面、窄面板、长中英标题；无裁剪/重叠/页面横向滚动；与 DSH 同版原生头部一致（最终 Figma）。 | AC-01,12 |

### 3.5 L5 隔离真机冒烟（`T-LIVE-*`）

每个认证 DSH 版本/平台单独记录：DSH 版本与 surface、OS、Chromium/Desktop 版本、隔离 home/profile、插件包 sha256、日期、执行者、通过/失败、截图/轨迹、已知缺口。**下表是记录模板；实际已执行证据见 [VERIFICATION.md](../VERIFICATION.md)，未记录的项不能算通过。**

| ID | 真机步骤 / 必须观察 | 对应 |
|---|---|---|
| T-LIVE-01 | 全新隔离 profile 安装候选 tarball 并启用：DSH 正常启动，插件 UI 出现，无控制台 uncaught/rejection；记录注入服务与插件版本。 | AC-15,16 |
| T-LIVE-02 | 打开会话 A：顶部保持 DSH 原生标题、PTC、右侧工具栏；`+` 在 PTC 后；下方次级导航为原生项但**无对话**；无重复标题、无其它标签。 | AC-01 |
| T-LIVE-03 | 点左侧「插件」：只出现 `插件` 根标签+`+`，会话 A 的头部/标签完全不在；插件页看起来与原生一致。 | AC-02 |
| T-LIVE-04 | 在插件上下文用 `+`→新建终端：出现终端子标签且 active；在真实终端输入并得到输出；左侧逻辑上下文保持插件。 | AC-03 |
| T-LIVE-05 | 点左侧 Github/自动化任务：只显示自己的根+`+`；切回插件：终端回来、active、仍可输入（输出保留）。 | AC-04 |
| T-LIVE-06 | Shell 子菜单（如宿主提供）选择 bash→新终端为 bash；浏览器新建→真实加载 https://example.com；切走再回浏览器页面仍在；关闭活动终端选邻，剩余终端仍可用；关闭后资源释放。 | AC-03,09 |
| T-LIVE-07 | 在会话上下文按 Figma 约定新增终端/浏览器/面板（需 Q-04 补图后）；切另一个会话时看不到；切回后原会话布局恢复且终端/页面状态保留。 | AC-03–05 |
| T-LIVE-08 | 在插件上下文 `+` 添加 Github 子标签：确认左侧仍高亮插件且子标签可见（S-02 的方案真实生效）；点左侧 Github → 只剩 Github 自己的上下文；再回插件→Github 子标签仍在。 | AC-06 |
| T-LIVE-09 | 关闭活动/非活动子标签、关闭其他/右侧、重开最近关闭、拖拽排序与刷新后顺序：每步对照 SPEC §4.6，根与 `+` 始终在。 | AC-07,08 |
| T-LIVE-10 | 整页刷新：无原生终端/浏览器幽灵；可持久化面板/顺序/活动项恢复；v0.3 旧数据键不变；Console/Network 无错误、无插件网络。 | AC-09,10,14 |
| T-LIVE-11 | 只用键盘完成：切换上下文、访问子标签、打开 `+`、新建后焦点、关闭/重开、Esc 回焦点；无焦点落 body。 | AC-12 |
| T-LIVE-12 | 停用插件→DSH 原生头部/面板/快捷键完全恢复，无插件标签/监听；重新启用→上下文布局重新加载且正常。 | AC-17 |
| T-LIVE-13 | DSH 原生桌面（macOS）在目标版本重做关键路径；若未执行，不得把 Desktop 写入已认证范围。 | AC-16 |

### 3.6 L6 升级与兼容矩阵（`T-UPG-*`）

| ID | 场景 / 断言 | 对应 |
|---|---|---|
| T-UPG-01 | 为每个认证 DSH 版本记录真实版本，跑完整 L1–L4 与 L5 关键路径；无 mock-only 冒充。 | AC-16 |
| T-UPG-02 | **原地 DSH 升级**：在隔离 profile 先用旧认证 DSH + 插件并产生 v0.4 状态（至少一个上下文含面板子标签和一个 live 终端）；停服→升级 DSH→启动同一 profile（不重装插件/不改数据）→插件仍加载（在声明范围内）、上下文布局/顺序/active 恢复、无幽灵/无崩溃。 | AC-16 |
| T-UPG-03 | **全新安装对照**：候选 DSH 的新 home 安装同一候选包，执行 T-LIVE-01–12 最小集；与 T-UPG-02 结果对比。 | AC-16 |
| T-UPG-04 | 下一候选 DSH（rc/next）是矩阵必跑项；通过后才扩 `engines.dsh`、更新 COMPATIBILITY/VERIFICATION 并发布。未过只记录缺口，不放宽范围。 | AC-16 |
| T-UPG-05 | 范围外 DSH 版本安装：确认由 DSH `incompatible-version` 拒绝加载，DSH 原生正常可启动；插件状态键不被改写；不是半加载/报错页。 | AC-16 |
| T-UPG-06 | 宿主负面契约（每个核心/可选端口各一组）：方法移除、改名、签名改变、返回 null、抛同步错、返回 rejected Promise、订阅无回调/抛错、迟到注入、slot 先有后消失。结果按 SPEC §8.1 C1/C2，无未捕获错误/循环/残留注册。 | AC-15,18 |
| T-UPG-07 | 版本号变化但 API 形态一致→插件正常工作（不靠版本号分支）；版本号不变但 API 缺失/改名→按能力探测退化，不误调用。 | AC-15,16 |
| T-UPG-08 | 数据兼容演练：v0.3.0 旧键存在→装 v0.4→旧键保留不导入；v0.4 写新键→回退 v0.3→旧键仍工作；移除插件→DSH 原生正常；新键 localStorage origin 改变→仅空布局无错误。 | AC-10,17 |
| T-UPG-09 | 真 host 读到的契约快照与 fake fixtures 对照评审；下一版本真机通过后把真实形状更新进 fixtures（防止 mock 漂移）。 | AC-15,16 |

## 4. 需求追踪（主测试映射）

| FR | 主测试 ID | 风险 |
|---|---|---|
| FR-01 | T-STATE-02,03,05,12；T-HOST-02,03；T-LIVE-05,08 | R-02 |
| FR-02 | T-STATE-03,12；T-VIEW-01,02,06；T-LIVE-02,03,05 | R-02 |
| FR-03 | T-STATE-03,04；T-VIEW-05,06；T-LIVE-04,05,07,08；T-UPG-02 | R-02,R-06 |
| FR-04 | T-STATE-05,06；T-HOST-02,04,05；T-VIEW-04,05,07；T-LIVE-04,08 | R-02,R-04 |
| FR-05 | T-STATE-05；T-HOST-03；T-VIEW-07；T-LIVE-08 | R-02 |
| FR-06 | T-STATE-04,06；T-VIEW-03,08；T-LIVE-02,03,09 | R-03,R-05 |
| FR-07 | T-HOST-07,08；T-VIEW-04；T-LIVE-04,06,07 | R-04 |
| FR-08 | T-STATE-06,07,08；T-VIEW-08；T-LIVE-09 | R-04,R-07 |
| FR-09 | T-HOST-08；T-LIVE-05,06,07,10 | R-04,R-08 |
| FR-10 | T-STATE-09–11；T-HOST-12；T-VIEW-12；T-UPG-02,05,08 | R-06,R-13 |
| FR-11 | T-VIEW-08–10；T-QUAL-06；T-LIVE-11 | R-09 |
| FR-12 | T-QUAL-02,03；T-STATE-09,11；T-LIVE-10 | R-06 |
| FR-13 | T-STATE-08；T-HOST-08；T-QUAL-05；T-LIVE-06,10 | R-07 |
| FR-14 | T-HOST-01,05,07,09–12；T-VIEW-11；T-UPG-06,07 | R-01,R-02,R-03,R-04,R-10 |
| FR-15 | T-QUAL-01；T-UPG-01–05,09；T-LIVE-01,13 | R-01,R-10,R-12,R-13 |
| FR-16 | T-STATE-11；T-HOST-11,12；T-LIVE-12；T-UPG-08 | R-04,R-06,R-09 |

## 5. 执行顺序、入口与退出门槛

1. **实现前**：Phase 0 的兼容性探针结果先落盘并评审；Q-04 视觉稿补齐。没有这些输入不编写生产 view。
2. **每阶段 TDD**：先写/更新测试再实现；L1 每提交跑；L3/L4 每个 PR 跑；`npm run verify` 及 Node 20/22/24（与现有 CI 结构对齐）保持绿。
3. **功能冻结点**：新测试套件全部 P0 用例在 fake hosts 通过后，再进 L5；真实版本的阻塞 bug 必须修并添加回归用例。
4. **发布前硬门槛**：G0–G5、PRD 成功指标、T-UPG-01–05 的认证范围版本均通过；所有 S0/S1 清零；未知宿主 fail-open 通过；文档/证据与包内容审阅完毕。
5. **结果记录规则**：只有当天实际运行并通过的测试才写 Pass；写明环境/版本/测试 ID/结果/链接；未执行的写 Not run 及原因。核验通过后由维护者更新 `docs/VERIFICATION.md` 和 `docs/COMPATIBILITY.md`。
6. **退出/回滚**：若真机/升级矩阵失败，不扩 `engines.dsh`、不发版；保留 v0.3.0 与旧存储，修复后重跑受影响层级及所有依赖回归。

## 6. 当前状态（2026-12-23）

- 当前合并候选通过 **74/74** `npm run verify`（Node 22.22.1）：54 项上下文标签测试 + 18 项 handoff 测试 + 2 项合并后 UI 集成测试。原计划中的部分 L1–L4 用例已实现，但并非每一项都有独立证据；明细以 [VERIFICATION.md](../VERIFICATION.md) 为准。
- 2026-12-23 在 DSH Desktop 0.3.0-rc.4 热加载合并 bundle，确认唯一交接入口、弹窗的真实模型/推理强度/上下文选项与 Esc 关闭。随后在隔离 DSH Web 0.3.0-rc.4 Chromium 中，用合并 bundle 以「最新状态」和「完整记录」各完成一次实际「开始会话」：新会话在同工作区创建并打开、模型/上下文/摘要标题正确、原会话不变；细节见 VERIFICATION.md。升级矩阵、VoiceOver、性能等发布门槛仍未完成。
- 当前已知系统风险：对 DSH 私有 slots/store/retainTabs/DOM 标记的依赖。v0.4 的测试目标之一是把这些风险暴露为可预测的降级，而不是堆叠更多正常路径用例。
- 已发布 npm latest 仍是 0.3.0；源 package.json 已 bump 到 0.4.0 候选但尚未发布。认证版本范围与完整结果仍待补齐。
