---
name: diff
description: 在固定比较规则下计算 candidate 与正式基线的结构化差异，并向当前 Agent 提供受 Scope 裁剪的审批摘要。
---

# Diff

- **模式**：写前 `automatic`；Conductor 与阶段 Agent 可 `requestable` 查询摘要。
- **输入**：candidate、正式快照、base digest、Scope、比较规则版本。
- **输出**：新增/修改/删除/引用/状态差异、受影响路径摘要、diff digest。
- **拒绝**：基线过期、类型不兼容、越出 Scope、差异无法受控审阅或违反历史策略。
- **边界**：不判断正确性、不接受删除、不应用 patch。

权威细节：[`../_design/tools.md#diff`](../_design/tools.md#diff)。
