---
name: verification
description: 在独立只读身份下验证正式 Requirement、Solution、Delivery 与证据，生成 VER 或 Finding。由 Verifier 执行；当前仅作为运行时契约，等待 Verifier 声明文件。
---

# Verification Profile

## 入口与流程

输入为正式 Requirement → Solution → Delivery 子图、只读 Deliverable、DLR 和可复现证据。

```text
Bootstrap 完成 → Plan / Trace → Execute 请求受限 Run → Assess
→ VER / Finding 候选 → Compose → Diff → Validate
→ 人工 Verification Gate → Apply → 写后校验 → Verification Gate
```

Verifier 的身份、上下文与写权限必须与 Builder 隔离；它不能修改 Deliverable、S 或 O Artifact。

## 退出

- 通过：正式 VER，当前执行结束。
- Finding：交回 Bootstrap & Route；不得自动挑选下游 Agent。
