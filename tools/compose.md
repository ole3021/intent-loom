---
name: compose
description: 将阶段 Agent 的结构化候选确定性装配为带 ID、Reference、provenance 与 base digest 的非正式 candidate envelope。
---

# Compose

- **模式**：`automatic`，在阶段 Agent 提交候选后执行。
- **输入**：Skill/Agent 候选、正式基线、Schema、Scope、来源信息。
- **输出**：内存或 `.loom` 中可删除的 candidate envelope 与装配诊断。
- **拒绝**：kind/path 越权、来源或基线缺失、字段无法无损装配、夹带未授权 Artifact。
- **边界**：不改写业务语义、不选择实体、不正式写入。

权威细节：[`../_design/tools.md#compose`](../_design/tools.md#compose)。
