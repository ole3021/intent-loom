---
name: solution-design-review
description: "独立审查完整 Solution 候选，并分类为结构修订、详细设计修订、用户澄清、Design Debt 或可确认；在 Review 时使用。"
---

# 审查 Solution 设计

## 目的与边界

独立检查候选是否完整、可实施、边界一致且能够形成准确交接。它不修改候选、不替用户作技术决定、不持久化 Debt，也不规定流程路由。

## 方法

1. 从固定 Handoff 与当前 Solution Specs 重建独立基线，不以 Author 摘要或内部推理代替依据。
2. 检查 App 边界、owner、Role、交付/运行边界与 Contract 语义核心；这些问题必须分类为 `revision_requires_structure`。
3. 检查组件、依赖、目录、协议 realization、数据访问、测试、Decision 与实施工作；不改变结构的问题分类为 `revision_requires_design`。
4. 只在用户掌握且会实质影响设计的技术事实缺失时提出 Clarification。
5. 对非阻塞的延期、风险或可后续处理改进提出 Design Debt 建议；不得用 Debt 覆盖无法实施或设计不完整的问题。
6. 检查实施工作是否具有明确目标、依赖、完成边界、设计约束和技术验证要求。

## 输出

返回互斥的 `revision_requires_structure`、`revision_requires_design`、`clarification_required`、`design_debt_identified`、`ready_for_confirmation`、`context_stale` 或 `cannot_review`。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
