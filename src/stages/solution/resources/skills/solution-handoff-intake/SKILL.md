---
name: solution-handoff-intake
description: "固定 Solution Run 消费的 Specification Handoff、当前 Solution 基线与最小影响范围；在 Structure、Review 或发布验证前使用。"
---

# 接收 Solution Handoff

## 目的与边界

将上游 Handoff 与当前 Solution 设计整理为可复核的固定输入范围。它不设计 App、组件或实现方案，不补写 Specification 事实，也不重新加载未声明的上游内容。

## 所需输入与可信来源

使用 Published Specification Artifact、Artifact 明确列出的 Domain Spec revisions、Trace slice、当前 Solution Specs、Design Debt Register 与用户明确提供的 Design Input。

## 方法

1. 解析所有上游引用，确认 Artifact、Domain Spec revision 与 Trace refs 可访问且彼此一致。
2. 提取本次需要承接的 Domain、Business Object、Requirement、Acceptance Criterion 与跨 Domain relation。
3. 对照当前 Solution Specs，标记受影响与明确不受影响的设计范围。
4. 拒绝 Draft Specification、未固定 revision、未发布 Solution 候选或仅凭 Trace 推断出的额外范围。
5. 形成固定输入清单与最小影响范围，供后续结构、详细设计、Review 与发布验证使用。

## 输出

返回 `handoff_baseline_ready`、`context_stale` 或 `cannot_proceed`，并提供可解析的范围与引用清单；不改变任何候选或正式对象。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 最小示例：[Handoff 引用片段](./examples/handoff-slice.md)。
- 确定性检查：[validate-handoff.js](./scripts/validate-handoff.js)：在固定基线前，将 Handoff 引用作为 JSON 输入；脚本仅检查 Artifact、精确 Spec revision 与 Trace 引用。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
