---
name: bootstrap-route
description: 为任何 Intent Loom 请求或 Finding 建立最小正式上下文，并将其路由到唯一最小合法 Profile。每次 Workflow 执行都必须先使用此 Profile。
---

# Bootstrap & Route Profile

## 输入

- 用户 Intent、Finding 或已批准 Evolution reentry 请求；
- 请求种子可达的正式 Artifact 与 Reference Graph 摘要。

## 流程

```text
Workflow 运行器调用 Kernel：Locate → Scope(bootstrap-read) → Parse → Index
→ Conductor 使用 Triage
→ 返回 mode、目标 Profile、允许 Scope、该 Agent 的 Tool capability、理由或 blocker
```

Triage 只分类，不产生正式 Artifact，也不替用户确认业务或架构选择。

## 路由结果

| 条件 | 目标 Profile |
| --- | --- |
| 新独立 Intent | Specification |
| S/O 不变的局部实现或 Delivery remediation | Delivery 或 Delivery Remediation |
| 已接受 Solution、Contract 或 Data 基线变化，S 不变 | Evolution，确认后重入 Solution |
| 已接受业务语义、Constraint 或 Acceptance Criteria 变化 | Evolution，确认后重入 Specification |
| 验证范围或证据本身有缺陷 | Verification Revision |
| 无法区分 | `blocked`，请求最少澄清 |

## 输出与完成

输出为非正式 routing result：`profile`、`reason`、`scope seed`、`required formal inputs`、
`tool capabilities` 或 `blocker`。只有目标 Profile 的 Gate 能产生正式状态。
