---
name: delivery-remediation
description: 仅修复不改变 Specification 或 Solution 的 Delivery Finding，并重新执行独立验证。由 Builder 与 Verifier 执行；当前仅作为运行时契约。
---

# Delivery Remediation Short Loop

```text
VER / Finding → Bootstrap & Route：remediate-delivery
→ 人工批准修复范围 → Delivery Profile 的受限修复部分
→ 新 DLR → Verification Profile → 新 VER
```

它不创建伪造 EVL，也不能用实现修复改变 S/O。若修复需要变更 S/O，则停止并重路由至
Evolution Profile。
