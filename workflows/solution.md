---
name: solution
description: 在 Solution 阶段将已通过 Specification Gate 的正式 Artifact，或获准的 Solution 重入请求，设计为 SOL、必要 Contract 与 ADR 候选。用于独立测试或集成 Architect、Design 和 Contract。
---

# Solution Profile

## 入口

仅接受通过 Specification Gate 的正式 S Artifact，或通过 Evolution Gate 且 `reentry = O`
的请求。负责 Agent 是 Architect；使用 Design 与 Contract。

Architect 是本阶段候选的语义负责人：它选择 Design、Contract 的使用次序，并可申请本阶段
允许的受限查询 capability。Kernel 自动执行 Scope、候选装配、校验与提交链；Architect 不
直接写正式 Artifact，也不直接启动 Builder。

## 流程

```text
Bootstrap 完成
→ Architect：Design / Contract
→ SOL / 必要 Contract / 必要 ADR 候选
→ Compose → Diff → Validate
→ 人工 Solution Gate
→ Apply → 写后校验 → Solution Gate
```

只有存在真实跨边界消费者时才创建 Contract；只有存在必须记录的架构替代方案、选择与影响时
才创建 ADR。Architect 不修改 Specification，也不实施代码。

## 输出与退出

- Gate 通过：正式 SOL、必要 Contract、必要 ADR，交给 Delivery Profile。
- Gate 退回或校验失败：在本 Profile 修订候选。
- 缺少通过 S Gate 的输入：`blocked`；不得从原始 Intent 直接进入 Solution。
