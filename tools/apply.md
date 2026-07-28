---
name: apply
description: 在 candidate、Scope、校验和人工确认完全匹配时，原子提交到正式区域；它是唯一正式写入口。
---

# Apply

- **模式**：`automatic-after-human-approval`；Agent 只能提交 candidate，不能申请或直通调用。
- **输入**：不可变 candidate、base/diff/validation digest、write allowlist、匹配人工确认、原子写策略。
- **输出**：正式 Artifact/Deliverable、实际写入清单、新 digest，并触发写后 Parse/Index/Validate。
- **拒绝**：确认缺失或不匹配、基线过期、写前校验失败、目标越权、原子提交/写后校验无法保证。
- **边界**：不生成候选、不部分提交、不调用外部系统、不自动修复错误。

权威细节：[`../_design/tools.md#apply`](../_design/tools.md#apply)。
