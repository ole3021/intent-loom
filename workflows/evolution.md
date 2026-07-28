---
name: evolution
description: 分析已接受业务或技术基线的变化与影响，形成 EVL 并由人工决定是否重入 Specification 或 Solution。由 Strategist 执行；当前仅作为运行时契约，等待 Strategist 声明文件。
---

# Evolution Profile

## 入口

适用于正式业务语义、Constraint、Acceptance Criteria、Solution、Contract 或 Data 基线变化，
尤其是跨 Domain、Contract、Data 或 Deliverable 的变化。

## 流程与退出

```text
Bootstrap 完成 → Trace / Impact → EVL 候选
→ Compose → Diff → Validate → 人工 Evolution Gate
→ Apply → 写后校验 → Gate
├─ 业务基线变化：reentry = Specification
├─ Solution / Contract / Data 基线变化：reentry = Solution
└─ 拒绝：结束，不修改下游 Artifact
```

“改为异步”必须由此 Profile 判断是否仅改变技术基线，还是同时改变送达、顺序、失败、重复等
业务可观察承诺。Strategist 不直接修改 S、O、代码或测试。
