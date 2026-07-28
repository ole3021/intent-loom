---
name: full-lifecycle
description: Intent Loom 的完整、串行治理流程。用于需要从请求或 Finding 路由到最小合法阶段，并在各阶段之间保留 Artifact、人工 Gate 与 Kernel 校验的场景。
---

# Full Lifecycle Workflow

## 角色

本文件是唯一的端到端流程规范。它不要求每次执行全部阶段；Conductor 必须先运行
Bootstrap & Route，再只选择正式 Artifact 确实需要变化的最小 Profile。

每个被选择的阶段 Agent 负责：读取该 Profile 提供的正式输入、选择已分配 Skill、申请
允许的 Tool capability，并生成该阶段候选。Workflow 只负责路由、Gate 和交接；Kernel
执行 Tool、校验候选并在确认后正式提交。

## 完整状态图

```text
请求或 Finding
→ Bootstrap & Route
├─ 新 Intent                         → Specification → Solution → Delivery → Verification
├─ 同一 Solution 内纯实现改动          → Delivery → Verification
├─ Solution / Contract / Data 基线变化 → Evolution → Solution → Delivery → Verification
├─ 业务语义或验收标准变化              → Evolution → Specification → Solution → Delivery → Verification
├─ Delivery Finding                   → Delivery Remediation → Verification
└─ Verification Finding               → Verification Revision
```

每个阶段的候选均使用相同治理链：

```text
Workflow 运行器调用 Kernel：Locate → Scope → Parse → Index → stage Scope
→ 阶段 Agent 选择 Skill，并申请允许的 Tool capability
→ Kernel：Compose → Diff → Validate
→ 人工确认 → Kernel：Apply → 写后校验 → Gate
→ Workflow：路由下一 Profile 或返回 revise / blocked
```

Gate 未通过、Scope 不明确、正式输入缺失、候选校验失败或人工未确认时，停止当前
Profile，返回精确 blocker；不得以模型猜测或下游实现绕过。

## Profile 组合规则

- `specification.md`、`solution.md`、`delivery.md`、`verification.md`、`evolution.md`
  是阶段 Profile；每个都可独立测试，但只能在 Bootstrap & Route 已确认其入口合法后执行。
- 两个 short loop 只处理相应类别的 Finding，不能被用作绕过上游 Gate 的普通入口。
- Profile 之间传递的唯一正式事实是通过 Gate 的 Artifact 子图；候选、聊天记录、模型记忆与
  `.loom/` 临时数据不构成下游输入。
- Agent 完成后只提交候选与 `ready-for-gate` 或 blocker；它不直接启动下一 Agent。Gate
  通过后，Workflow 才将正式输出路由到下一 Profile。
- “非功能性”不是跳过阶段的依据。只有正式 S Artifact 不变时才不调度 Specifier；只有
  正式 O Artifact 不变时才不调度 Architect。

具体入口、输入、输出和停止条件见同目录各 Profile 文件。
