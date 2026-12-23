# 开发计划 — v0.4 左侧上下文标签工作区

| 项目 | 内容 |
|---|---|
| 状态 | 计划草案（2026-12-21）；未开始实现，未占用版本号 |
| 输入 | [PRD](PRD.md) · [SPEC](SPEC.md) · [Figma 06](https://www.figma.com/design/clFsOfKrhgsNBU7aQp55NC/DSH-Tab-Workspace?node-id=16-189) |
| 当前代码基线 | v0.4 合并候选：`package.json` v0.4.0（未发布）；`npm run verify` 74/74（2026-12-23）。本计划下方保留原规划/阶段说明，实际状态见 [IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md) / [VERIFICATION.md](../VERIFICATION.md) |
| 估算 | 单人约 21–32 个工程日（约 4–6.5 周净开发）；前提是 Phase 0 在 3 天内得到可行宿主端口，否则重新估算。 |

> 估算为**规划范围**，不是承诺；Phase 0 的宿主 API 可行性、会话+子标签视觉补齐、原生终端保活方式是最大不确定项。

## 1. 开发策略

1. **先证明宿主接缝，再写功能。** 先做 Phase 0 技术探针；没有可靠「左侧点击来源」或安全头部接入，就不能把旧原型意译成脆弱的 DOM hack。
2. **先纯状态、后适配器、再视图。** `WorkspaceState` 无 React/DSH/DOM 依赖；所有宿主访问从 `src/host/` 端口进入。
3. **按上下文语义做垂直切片。** 第一个可用切片：会话/插件上下文切换、顶级标签只显示当前上下文、`+` 出现且归属正确；之后再加 reorder/reopen/native。
4. **升级测试是功能的一部分。** 每个功能交付时同步加入「能力缺失/形态变化/宿主抛错」用例，最后再补真实版本矩阵。
5. **里程门禁。** 每个阶段出口有时间盒与产物；不达标就调整范围/回修，不带着错误的基础继续叠加代码。

## 2. 目标结构（建议，Phase 0 后可调整）

```
src/
  index.js              // Client 入口：inject/apply；注册清理器；最外层 try/catch
  workspace/
    context-state.js    // 纯上下文布局、归约操作、规范化、容量规则（无 DSH/React/DOM）
    storage.js          // schema 1 编解码、旧键隔离、隐私字段白名单
    picker.js           // + 菜单分组/启用条件（可纯函数）
  host/
    port.js             // HostPort / Capability 形状与文档化约束
    probe.js            // 轻量能力探测，副作用隔离
    dsh-adapter.js      // DSH 具体映射；最了解版本差异的层
    navigation.js       // 左侧来源、面板/会话显示、逻辑高亮
    native-content.js   // 可选终端/浏览器/Shell 适配（无 preserve host method）
  controller.js         // 仅编排：状态 + HostPort；串行/防回声/清理
  view.js               // 当前上下文标签/根头部/菜单；只吃 view-model 和 dispatch
  i18n.js / styles.css  // 只放插件自有文案/前缀样式，主题 token 化
client.js               // 生成物：仅由 npm run build 更新
```

逐步替换旧模块：`src/state.js` 的全局 tabs 模型退役（新特性分支）；`src/native-tabs.js` 的探索成果保留为参考，但其中的私有 `slots._scopes/_host` 依赖、`retainTabs` 包装与 useEffect 逻辑**不得原样搬入**；`src/layout.js` 的 DOM marker 定位若无法通过 Phase 0 端口化则删除或隔离到受限 fallback，不进入业务层。

## 3. 分阶段计划与门槛

### Phase 0 — 宿主兼容性探针（阻断项，2–3 工程日）

**目的**：证实/否定 v0.4 所需的宿主能力，并把真实 API 形状写入文档。只在隔离 home/profile 的临时探针中做，不修改用户 profile，不把探针代码当生产实现。

| 探针 ID | 需要回答 | 通过条件 |
|---|---|---|
| S-01 导航来源 | 点击左侧菜单/同一已高亮项/不同会话时，能否从宿主得到独立于 `layout.activePanelId` 的 left-nav 信号？`+` 子标签选择能否不被误判为切上下文？ | 能在两类操作（含左侧点击一个与当前子标签同名面板）正确分类，并写出对应 fixtures。 |
| S-02 逻辑高亮 | 当会话上下文显示一个全局面板子标签时，DSH 侧栏高亮会跟随宿主 active 面板吗？插件能否在不改宿主数据模型的前提下保持左侧仍高亮逻辑上下文？ | 有可接受方案（官方 API/slot 优先）；否则记录为阻塞并选择产品降级（例如 + 只能新增终端/浏览器，或暂停面板子标签）。 |
| S-03 原生头部接入 | 能否在 DSH 原生标题行 PTC 后放 `+`、隐藏重复的「对话」次级入口，同时保留其它原生头部/次级导航与行为？ | 有官方/可维护扩展点，或明确接受并记录有限 DOM 适配的范围/失败探测；否则与产品确认降级版式，不能悄悄用 selector 硬改。 |
| S-04 原生终端/浏览器 | 能否让中间标签的 DSH 原生 body 在上下文切换后存活、关闭彻底释放，且**不包装/改写 `webTerminals.retainTabs` 等宿主共享方法**？ | 有非侵入方案；否则标记 `nativeKeepAlive` 不可用，原生命令不发布为承诺/按产品范围处理。 |
| S-05 会话/面板切换 | 当前会话 id、左侧会话点击、`layout.selectPanel`、全局面板目录/图标/名称/顺序的官方/稳定接口映射；重载时目标是否自动恢复？ | 写出端口映射表与超时/失败语义；至少能可靠识别当前真实目标。 |
| S-06 打包与版本 | DSH 对 Client external、`engines.dsh`、候选版本的隔离安装方式；能否在 CI/本地自动化起隔离 profile？ | 新版本矩阵可复现执行，或明确哪些是 release manual gate。 |

**交付物**：`docs/v0.4/HOST-COMPATIBILITY.md`（映射/形状/探测/限制/回退）、最小探针记录（不改 main 或放临时分支）。

**G0 退出门槛**：S-01/S-02/S-05 有可用方案，或产品书面同意明确降级范围；S-03/S-04 若不可用，决定 AI 是暂缓该功能还是采用降级。**若核心导航来源无法区分 left-nav 与 `+` 切换，停止编码并重新评审架构，不接受靠猜测上线。**

### Phase 1 — 上下文状态核心（2–3 工程日）

- 新建纯状态模块（建议 `src/workspace/context-state.js`、`storage.js`），实现 SPEC §3/§4 数据结构、操作：ensureContext、activateContext、addChild、activateTab、closeChild、closeOthers、closeRight、reopen、reorder、evict/limits。
- 实现 schema 1 清洗/序列化、隐私白名单、损坏/未来 schema 回退；旧键 `dsh.tabworkspace.v1` 只做「不读不写」的守护测试。
- 定义 HostPort/Capability 类型约定、reason codes 与诊断出口；不加 React/DOM。
- **G1**：纯状态用例覆盖每个不变式、容量边界、随机序列性质测试（任意操作序列后 invariant 仍成立）；不依赖宿主即可运行。

### Phase 2 — HostPort 与上下文编排（4–6 工程日）

- 按 Phase 0 映射实现 `probe`、`dsh-adapter`、`navigation`；所有宿主调用包裹为可判定结果；`coreCapabilities` 缺失时不注册任何 UI。
- 重写 controller：activeContext、宿主来源路由、防回声/串行化、启动恢复、内部显示请求失败回滚；不把旧的全局 `tabs` 当主状态。
- 实现最小可运行视图：当前上下文根标签、仅当前上下文（无子标签）与 `+` 占位；先不追求所有美化。
- 测试驱动：用版本化 fake host 模拟正常/缺能力/抛错/异步乱序/迟到事件/重复导航；对每条状态转换做回声测试。
- **G2**：真实隔离 DSH 上能点左侧会话/插件、只显示当前根；`+` 可见且不切换左侧；所有核心端口失败路径不破坏 DSH。

### Phase 3 — 原生外观与可访问标签行（4–6 工程日）

- **前置**：产品确认 Q-04「会话上下文 + 子标签」Figma；没有确认就不临时造版式。
- 会话上下文：按最终 Figma 06 实现原生标题行 PTC 后 `+`、移除「对话」次级入口；保留其余 DSH 原生头部/次级导航；正文无重复标题。
- 全局面板上下文：根/子标签行与宿主主题一致，不重画内容面板；子标签激活/关闭/拖拽/溢出。
- 键盘/焦点：所有 P0 无障碍路径、aria、live region、菜单焦点恢复、焦点不落 body、终端输入不被插件拦截。
- 不同宽度/主题/中英文/长标题真实渲染走查；只使用主题 token、`dsh-tabw-` 前缀，不覆盖宿主全局样式。
- **G3**：Figma 关键状态视觉对照通过；真实 DSH 中键盘和鼠标冒烟；无障碍树状态符合 SPEC §7；DOM/样式修改范围有记录。

### Phase 4 — `+` 上下文新增、原生内容与标签操作（4–6 工程日）

- 上下文作用域 Picker：Reopen（本上下文）→ 新建内容（终端 + Shell、浏览器）→ 全局面板（排除当前根、已添加只激活）。
- 原生终端/浏览器 occurrence 生命周期：创建/显示/跨上下文隐藏但存活/关闭释放/停用清理；只有 Phase 0 认可的 `NativeContentPort` 才启用，否则隐藏对应动作（记录局限）。
- 面板子标签：`+` 添加当前上下文、同名左侧点击的语义边界、侧栏高亮协调（依赖 S-02 方案）。
- 关闭/批量/重开/拖拽排序、资源上限、失败回滚与错误边界；`+` 操作生成新子标签后 active/focus 正确。
- **G4**：PRD 场景 US-03…US-07 在隔离真实 DSH 通过；关闭后无进程/注册泄漏；资源超限不杀已有标签。

### Phase 5 — 持久化、升级韧性与迁移演练（2–3 工程日）

- Reload/重启恢复面板子标签/顺序/active；原生标签清空无幽灵；旧键字节不变；损坏/未来 schema/存储不可用/其他 origin 行为符合 SPEC。
- `engines.dsh` 仅填已证明范围；补 canary/升级回归脚本（隔离 profile 的原地升级与全新安装）；能力移除/改名/抛错的安全模式矩阵；日志 reason codes 去重。
- 执行「宿主升级前已有 v0.4 状态」的真实 upgrade-in-place 演练；运行停用/重新启用/回退 v0.3 的清理兼容检查。
- **G5**：TEST-PLAN §5 全部通过；跨版本结果写入 COMPATIBILITY/VERIFICATION；不存在对宿主共享方法改写的静态检查。

### Phase 6 — 全量验证与发布准备（3–5 工程日）

- `npm run verify` + 新测试套件；真实 DSH Web/Desktop（各自认证范围）端到端；性能/内存/启动开销记录；无障碍手测。
- 更新 `CHANGELOG.md`、README/README.zh、`docs/COMPATIBILITY.md`、`docs/VERIFICATION.md`、旧 PRD/SPEC 的规划指引；Figma 与 SPEC 对齐；审阅完整 diff 与包内容。
- 版本与发版：仅在全部门禁通过且**用户明确同意发布**后 bump 到 0.4.0、更新 engines，遵循 `docs/PUBLISHING.md` 走 OIDC provenance；本计划不含自动发版。
- **G6（DoD）**：见 §6。

## 4. 日程与并行关系（规划值）

| 阶段 | 净工程日 | 依赖 | 可否并行 |
|---|---:|---|---|
| P0 探针 | 2–3 | 最终原型、隔离 DSH 环境 | 与 P1 纯状态可部分并行（不同文件）；G0 阻断 P2 |
| P1 状态 | 2–3 | SPEC §3/§4 | 与 P0 并行 |
| P2 适配/编排 | 4–6 | G0、G1、HostPort 约定 | 部分视图可并做假数据 |
| P3 UI/无障碍 | 4–6 | Q-04 补图、P2 最小视图、P0 S-03 | 与 P4 picker 模型可先做纯函数 |
| P4 新增/原生/操作 | 4–6 | P0 S-02/S-04、P2、P3 | 原生内容需独立端口 |
| P5 持久化/升级 | 2–3 | P2/P4 功能稳定 | 可滚动做，不等到最后才发现问题 |
| P6 验证/发布准备 | 3–5 | 全部 G0–G5 | 文档/真机并行 |
| **合计** | **21–32** | | 单人约 4.5–6.5 周；多人可缩短但需测试/合并成本 |

主要依赖和关键路径：P0 → HostPort → UI 接入 → 用户场景；任何 S-01/S-02/S-03/S-04 不可行都可能改变范围/估算，立即回报而不是硬撑。

## 5. 变更管理、质量与版本发布

- **改动前**：先补齐缺失的会话子标签原型（Q-04）和 Phase 0 兼容性备忘；以 PR 分阶段合并。每阶段保持 `npm run verify` 绿。
- **代码审查重点**：host import 只出现在 `src/host/` 与薄入口；无 `webTerminals.retainTabs =` 之类赋值；无业务层 DOM 选择器；每个 `effect/subscribe/timer/AbortController` 都配对清理；没有 `console.error` 作为唯一用户反馈。
- **CI 分层**：Node 20/22/24 跑快速单测/React-jsdom/bundle check；增加宿主契约 fixtures 矩阵（可纯 Node）。真实 DSH 的版本矩阵需要可用的安装源与隔离环境，若 GitHub 托管 runner 无法保证，则作为不可省略的发布前人工/脚本门禁并留日志；不得以 mock 通过冒充真机通过。
- **兼容看门狗**：关注 DSH 的 prerelease/stable；在发布后 2 个工作日内跑候选版本矩阵（目标，不是无条件 SLA）。结果进入兼容性表；通过后才扩 `engines.dsh` 并发兼容补丁。
- **回滚**：保留 v0.3.0 npm 版本与旧存储键；新代码出现问题可用 DSH 插件管理停用/回退 0.3.0；新键不会破坏旧键。安全模式下无需手改 DSH 文件。
- **发版**：更新 version/engines/生成物/证据后按 PUBLISHING.md 做精确版本安装验证；不跳过审批。v0.4.0 目前只是规划，不是 npm 版本。

## 6. 完成定义（DoD）

- [ ] G0 兼容性探针文档已提交，所有 `HostPort` 映射有真实宿主证据，S-01/S-02 阻塞项关闭或产品书面接受降级范围。
- [ ] SPEC §1 的 7 条核心不变式均有自动化（含任意操作序列/宿主失配）证明。
- [ ] TEST-PLAN 全部 P0 用例在认证环境通过；隔离 profile 真机冒烟通过并记录版本/日期/局限。
- [ ] DSH 版本矩阵（至少当前认证版本 + 下一候选）的契约测试和「原地升级/全新安装」结果已写入文档。
- [ ] 未知/缺失/抛错/延迟宿主能力全部 fail-open，无未捕获异常/无限重试/泄漏；DSH 原生界面验证可用。
- [ ] 没有直接依赖 DSH 私有字段的业务代码、没有包装宿主方法、没有新增 npm 运行时依赖/网络/遥测。
- [ ] `npm run verify`、`npm pack --dry-run --json` 与静态文档检查通过；diff/生成物审阅完成；代码未在未经授权情况下发版。
- [ ] README/CHANGELOG/COMPATIBILITY/VERIFICATION 与真实结果一致，包含已知限制与回滚方式。
