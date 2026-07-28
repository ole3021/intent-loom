---
name: parse
description: 由 Workflow 在 Scope 限定的文件集合内按 Schema 确定性解析 Artifact 与结构元数据，并保留来源诊断。
---

# Parse

- **模式**：`automatic`。
- **输入**：Locate 结果、bootstrap read Scope、预期类型、Schema 版本、内容 digest。
- **输出**：结构化节点、Artifact ID、Reference、来源位置、语法诊断。
- **拒绝**：范围外文件、类型/版本不支持、读取中变化、编码/语法无效或超过上限。
- **边界**：不修复、不补字段、不解释业务、不接受临时 draft 为正式 Artifact。

权威细节：[`../_design/tools.md#parse`](../_design/tools.md#parse)。
