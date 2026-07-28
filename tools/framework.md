---
name: intent-loom-kernel-tools
purpose: 为 Intent Loom Workflow 运行器提供 Kernel Tool 的共享执行、授权和结果边界。
---

# Intent Loom Kernel Tools

## 运行模型

Tool 由 Workflow 运行器编排，并由 Steward Governance Kernel 实际执行。阶段 Agent 可选择
已分配 Skill，并申请当前 Profile 允许的 Tool capability；它不拥有 Tool 实现、通用文件
系统、Shell 或正式写入权限。

```text
Workflow：在固定节点自动调用治理 Tool
Agent / Skill：申请允许的查询或受限执行 Tool
Kernel：按 Profile、Scope、基线与人工授权执行、拒绝或裁剪结果
```

`Apply` 是唯一正式写入口。Agent 提交 candidate，不直接写 Artifact；只有人工确认、
Validate 与 Gate 条件匹配后，Workflow 才会通过 Kernel 执行 Apply 并路由下一阶段。

## 调用模式

| 模式 | 含义 |
| --- | --- |
| `automatic` | Workflow 在固定节点调用；Agent 不可跳过。 |
| `requestable` | Agent 可在其 capability 范围内申请；Kernel 先执行 Scope。 |
| `execute-request-only` | 仅 Builder/Verifier 通过 Execute Skill 申请。 |

所有调用都必须含有 workflow、profile、stage、agent、base digest、Scope 与已有人工授权。
缺少任一必要上下文，或 Scope/基线/确认不匹配时，Kernel 必须 fail closed。

完整权威契约见 [`../_design/tools.md`](../_design/tools.md)。
