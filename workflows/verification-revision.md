---
name: verification-revision
description: 仅修订有缺陷的验证范围、追溯、检查或证据处理，并生成新的 VER；不修改 Deliverable 或上游 Artifact。由 Verifier 执行；当前仅作为运行时契约。
---

# Verification Revision Short Loop

```text
VER / Finding → Bootstrap & Route：revise-verification
→ Verifier 修订 Plan / Trace / Execute / Assess
→ 新 VER 候选 → 人工 Verification Gate → Gate
```

此流程不调度 Builder、Architect、Specifier 或 Strategist。若发现 Requirement、Solution 或
Delivery 本身存在缺陷，停止并交回 Bootstrap & Route。
