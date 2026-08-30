---
name: app-domain-detail-design
description: "在已对齐结构内形成 App 与 App-Domain 的组件、依赖、数据责任、约束和 Decision 详细设计；在 Design 时使用。"
---

# 设计 App-Domain 详细实现

## 目的与边界

将一个 App 对一个 Domain 的实现责任细化为可实施设计，而不修改已对齐的 App 边界、owner、Role 或 Contract 语义核心。

## 方法

1. 为每个受影响 App-Domain 切片明确 Requirement 覆盖、生命周期实现与本地责任。
2. 切分组件及其职责、依赖方向、数据访问与状态责任，避免跨 Role 复制业务规则。
3. 为必要的 Contract 补足技术 realization、错误处理、一致性、安全、运行和兼容性约束。
4. 将会影响实现方式的重要选择记录为 Decision：候选方案、选择结果、依据约束与主要取舍。
5. 只在已确认设计与用户技术事实足够时生成细节；否则形成最小 Clarification，不按框架惯例猜测。

## 输出

返回 `design_candidate_ready`、`technical_clarification_needed`、`structure_revision_suspected`、`context_stale` 或 `cannot_proceed`。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
