---
name: delivery
description: 在 Delivery 阶段依据已通过的 Solution 与批准范围，生成并受控写入 Deliverable patch 与 DLR 候选。由 Builder 执行；当前仅作为运行时契约，等待 Builder 声明文件。
---

# Delivery Profile

## 入口与流程

输入为通过 O Gate 的正式 Artifact、目标代码基线、Existing DLR 与批准范围。

```text
Bootstrap 完成 → Plan → 人工批准文件与风险范围
→ Implement → Compose → Diff → Validate → Apply
→ Execute 请求受限 Run → Capture
→ DLR 候选 → Delivery Gate
```

只有 Workflow 可调用 Apply；Builder 不生成 VER，也不将代码偏差反写为 Specification。

## 退出

通过 Delivery Gate 后必须进入独立的 Verification Profile；失败或偏差返回明确 DLR/阻塞信息。
