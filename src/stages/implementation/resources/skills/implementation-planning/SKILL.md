---
name: implementation-planning
description: "将固定 Solution Handoff 转换为范围受控的实施工作、代码位置、依赖、验证与完成边界；在 Implementation Prepare 和实施计划更新时使用。"
---

# 规划 Implementation

## 目的与边界

把已固定的上游 Implementation Unit 组织为可执行计划。它不新建设计、不改变 App / Domain 边界，也不把代码库现状反推为新的业务或 Solution 事实。

## 所需输入与可信来源

使用固定 Solution Handoff、Code Baseline、已声明环境事实和当前代码库中可观察的实施位置。Solution Artifact 与精确 Solution Spec revisions 是设计权威。

## 方法

1. 为每个 Implementation Unit 建立目标、受影响位置、依赖、完成边界与技术验证要求。
2. 区分代码、配置、迁移、测试和工程文档工作，并明确其执行顺序。
3. 标记需要用户环境事实的地方；环境事实不得扩张 Solution 范围。
4. 发现无法在现有设计内落实的责任、Contract 或一致性约束时，提出 `solution_revision_required` 发现。
5. 将不受影响部分明确排除，避免为便利扫描或修改无关代码。

## 输出与禁止事项

返回实施计划或设计缺口发现。不得修改代码、形成 Code Result、制定新的架构模式或把模型偏好写成 Solution 约束。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
