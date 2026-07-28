---
name: specification
description: 在 Specification 阶段将一个已路由的新 Intent 或获准的业务重入请求，澄清并建模为可验证的 INT、DOM、必要 FEA 与 DEC 候选。用于独立测试或集成 Specifier、Clarify 和 Model。
---

# Specification Profile

## 入口与边界

仅接受 Bootstrap & Route 选择的“新 Intent”，或已通过 Evolution Gate 且 `reentry = S`
的请求。负责 Agent 是 Specifier；使用 Clarify 与 Model。

Specifier 是本阶段候选的语义负责人：它选择 Clarify、Model 的使用次序，并可申请本阶段
允许的受限查询 capability。Kernel 自动执行 Scope、候选装配、校验与提交链；Specifier 不
直接写正式 Artifact，也不直接启动 Architect。

正式输入是 Original Intent、人工已确认反馈、当前范围相关的正式 S Artifact 与受限
Existing Project Context。不得把代码、候选、聊天记忆或 `.loom/` 临时数据当作业务事实。

## 最小流程

```text
Bootstrap 完成
→ Clarify
├─ needs_clarification / blocked：返回问题或 blocker，停止
└─ ready
   → Model
   → INT / DOM / 必要 FEA / 必要 DEC 候选
   → Compose → Diff → Validate
   → 人工 Specification Gate
   → Apply → 写后校验 → Specification Gate
```

Clarify 的问题经人工回答后，以新的显式输入重新运行；Model 不能把未确认假设建模为
事实。不存在真实业务选择时，`DEC` 必须为空；不存在独立业务规则与 Acceptance Criteria
时，`FEA` 必须为空。

## 输出与退出

| 结果 | 输出 | 后续 |
| --- | --- | --- |
| 澄清中 | 问题、未确认假设、`ask_human` | 人工回答后重试本 Profile |
| 阻塞 | 精确 blocker | Conductor 请求缺失输入 |
| Gate 退回 | 校验或人工反馈 | 修订候选后重试本 Profile |
| Gate 通过 | 正式 INT、DOM、必要 FEA、必要 DEC | 交给 Solution Profile |

不得生成 SOL、Contract、ADR、代码、测试、实施计划或任何正式 O/L/V/E Artifact。

## 独立测试

本 Profile 可以不加载 Architect、Builder、Verifier 或 Strategist。测试输入、观察点和
通过条件见 [`references/specification-test.md`](./references/specification-test.md)。
