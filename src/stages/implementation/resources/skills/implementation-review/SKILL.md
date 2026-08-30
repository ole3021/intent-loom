---
name: implementation-review
description: "独立审查 Implementation 候选的 Solution 忠实性、范围、代码质量与技术验证充分性，并分类实施修订、澄清、Solution 缺口或可确认结果；在 Review 时使用。"
---

# 审查 Implementation

## 目的与边界

独立检查候选是否可被 Confirm 与发布。它不修改候选、不替用户确认、不直接写入 Feedback，也不决定流程路由。

## 所需输入与可信来源

使用固定 Solution Handoff、Code Baseline、实施计划、完整候选、技术验证结果、澄清答案与当前 Trace。Solution Handoff 是设计权威，代码候选不是设计权威。

## 方法

1. 检查每项实施工作是否可映射至 Solution Artifact、精确 Solution Spec revision、代码位置与完成边界。
2. 检查是否扩大范围、绕过 Contract、引入隐式依赖、复制规则或改变数据责任。
3. 检查代码质量、迁移、依赖、测试与技术验证是否适用且可复核。
4. 将发现互斥分类：实施修订、用户工程澄清、Solution 修订或可确认；无法忠实实施必须是 `solution_revision_required`。
5. 只有所有阻塞发现关闭、限制明确且验证满足适用门槛时，才返回 `ready_for_confirmation`。

## 输出与禁止事项

返回分类审查结果与证据。不得以 Design Debt、限制或摘要掩盖设计缺口，也不得关闭 Feedback 或形成 Code Result。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
