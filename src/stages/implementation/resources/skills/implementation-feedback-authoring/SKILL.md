---
name: implementation-feedback-authoring
description: "将无法忠实实施 Solution Handoff 的阻塞性设计缺口组织为结构化 Implementation Feedback，并校验其闭合条件；在 Review 发现 solution_revision_required 时使用。"
---

# 编写 Implementation Feedback

## 目的与边界

把阻塞性设计缺口写成可追溯、可由新 Solution Handoff 闭合的 Feedback。它不修改 Solution Specs、不直接持久化 Feedback，也不将实现问题错误升级为设计缺口。

## 所需输入与可信来源

使用固定 Solution Handoff、Code Baseline、阻塞 Implementation Unit、审查证据和已确认的不受影响工作。不得引用未固定或无关的设计内容。

## 方法

1. 说明无法忠实实施的最小原因，并精确引用 Solution Artifact、Spec revision、Implementation Unit 与受影响代码位置。
2. 区分需要的 Solution 修订事实和可由实施修复的技术问题；后者不得创建 Feedback。
3. 声明阻塞工作、不受影响工作、建议下一步与任何候选限制。
4. `resolved` 时要求新的完整 Solution Handoff：新 Solution Artifact、精确受影响 Specs revisions 与 Trace slice 必须共同明确解决原缺口。
5. `retired` 时要求记录反馈不再适用的原因；不得以人工状态变更伪造解决。

## 输出与禁止事项

返回 Feedback 候选或分类发现。不得关闭 Feedback、恢复旧 Implementation Candidate、修改 Solution 或发布结果。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 确定性检查：[validate-feedback-resolution.js](./scripts/validate-feedback-resolution.js)：从标准输入接收 Feedback JSON，仅检查 `resolved` / `retired` 的最小闭合形态。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
