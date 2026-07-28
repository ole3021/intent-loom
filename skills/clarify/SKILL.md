---
name: clarify
description: 在 Specification 阶段识别会影响范围、业务规则、约束、假设或验收标准的缺失事实；输出最少且可回答的澄清问题。由 Specifier 使用，不生成正式 Artifact、技术方案或代码。
---

# Clarify

## 职责

Clarify 只判断：为了形成可验证 Specification，还缺少哪些会改变范围、业务规则、
约束、假设或 Acceptance Criteria 的事实。它将这些缺口变成最少、明确且可由人工回答的
问题。

## 使用条件

仅在 Specification（S）阶段由 Specifier 使用。当输入已经足以形成无歧义、可验证的
规格时，返回 `ready`，不得为了追求完整而制造问题。

## 输入与输出

输入输出交换格式及字段解释见
[`references/input-output.md`](./references/input-output.md)。最小 YAML 示例见：

- [`references/input.example.yaml`](./references/input.example.yaml)
- [`references/output.example.yaml`](./references/output.example.yaml)

这些文件是 Skill 与 Workflow 间的非正式 exchange envelope，不是 INT、DOM、FEA 或
DEC 的正式 Artifact Schema。

## 规则

1. 只依据明确输入和已批准 Artifact；不得从代码、模型记忆、未批准 draft 或 `.loom/`
   数据补全业务事实。
2. 只提出会影响 Specification 的问题。措辞、实现偏好或低影响细节不是澄清理由。
3. 每个问题必须说明：缺少什么、为什么影响规格、回答后影响哪个范围或规则。
4. 可由现有已确认事实回答的问题，不得再次询问。
5. 不替用户选择答案；可提供互斥选项帮助回答，但不得把推荐选项当作事实。
6. 不生成 INT、DOM、FEA、DEC、SOL、Contract、ADR 或代码候选；它只返回问题、
   已确认事实、未确认假设和状态。
7. Clarify 本身不需要申请 Tool、不写文件、不运行命令，也不改变 Workflow 或人工 Gate；
   如需受限上下文，须由 Specifier 在其 Tool capability 范围内申请。

## 完成标准

当输出能让人工一次理解“需要回答什么、为什么需要回答、回答后影响什么”，且没有遗漏
会阻止 Model 形成可验证 Specification 的关键事实时，Clarify 完成。
