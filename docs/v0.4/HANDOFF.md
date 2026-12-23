# v0.4 工作交接（当前）

> 更新时间：2026-12-23（Asia/Shanghai）。本文替代 2026-12-21 的本地候选快照；旧版本可在 git 历史中查看。

## 当前状态

- 仓库：`dsh-tab-workspace`；当前 `HEAD` 见 `git log -1`（2026-12-23 交接合并基准为 `aec768a`，后续的版本/文档修复以最新提交为准）；工作区应保持干净。
- npm `latest` 仍是已发布的 **0.3.0**。源包版本已 bump 到 **0.4.0 开发候选**（`package.json` 与 `package-lock.json`），但**未发布**，不要误认为已发版。
- `npm run verify`：**74/74** 自动化测试通过 + repository checks（原 54 + 迁移的 handoff 18 + 新增合并后 UI 集成测试 2；2026-12-23 在 Node 22.22.1 复测）。
- DSH Desktop 0.3.0-rc.4 运行实例已加载合并 bundle。当前 desktop profile 仅 `dsh-tab-workspace` active；原独立 `dsh-agent-handoff` bundle 已移除（旧目录仅作本机备份）。

## 已实现

- 上下文标签：每个左侧菜单/会话独立标签、scoped `+`、原生终端/浏览器子标签、独立 schema-1 存储、运行指示。
- 交接（合并自 `dsh-agent-handoff@0.1.0`）：会话标题栏无框蓝色双箭头，模型/推理强度选择，最新状态/完整记录，当前工作区新建独立会话，自动摘要标题重试路由。细节见 [AGENT-HANDOFF.md](../AGENT-HANDOFF.md)。
- 实机检查（2026-12-23）：合并后仍只有一个交接入口；弹窗显示真实模型/推理强度和上下文选项，Esc 关闭。随后在隔离 DSH Web 0.3.0-rc.4 Chromium 中用合并 bundle 分别实跑「最新状态」与「完整记录」：两次都新建并打开同工作区会话、模型和交接提示正确、标题从 fallback 转为 provider 摘要，原会话不变。详见 [VERIFICATION.md](../VERIFICATION.md)。
- 交接未实现的原型项：Fast 开关、终端打开方式；07 早期蓝色圆底入口改为 Figma 08 v0.2 无框箭头。

## 文档入口与后续

- 现状与偏差：[IMPLEMENTATION-NOTES.md](IMPLEMENTATION-NOTES.md)、[PRD](PRD.md) §13.5、[SPEC](SPEC.md) §11.6。
- 证据：[VERIFICATION.md](../VERIFICATION.md)、[COMPATIBILITY.md](../COMPATIBILITY.md)；测试计划见 [TEST-PLAN.md](TEST-PLAN.md)。
- 下一步 P0：合并后的两种上下文交接已在隔离 DSH Web 实跑成功（见上）；发布前仍需补完升级矩阵、无障碍与性能门槛，并在需要时追加当前 Desktop 实例的验收记录。
- 发布是独立步骤：按 [PUBLISHING.md](../PUBLISHING.md) 更新版本/市场并明确请求用户授权，不要在这里自动发布。
