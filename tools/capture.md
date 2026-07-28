---
name: capture
description: 采集、限量、脱敏并标记命令、测试和校验的临时原始证据；不将其作为正式状态保存。
---

# Capture

- **模式**：Delivery/Verification `automatic`；Builder/Verifier 可 `requestable` 查询自身摘要。
- **输入**：Execute/Tool 结果、命令标识、环境摘要、时间、内容上限、脱敏规则、Scope。
- **输出**：`.loom/raw-evidence/` 或内存中的临时 locator、digest、截断与脱敏诊断。
- **拒绝**：来源不明、Secret 无法可靠脱敏、大小超限、目标不在临时区或试图直接写入正式 Artifact。
- **边界**：不认定测试通过、不创建 DLR/VER、不长期保存证据。

权威细节：[`../_design/tools.md#capture`](../_design/tools.md#capture)。
