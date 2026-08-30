---
name: code-change-execution
description: "在固定 Solution 设计与实施计划内形成代码、配置、迁移、测试和工程文档变更候选；在 Implementation Implement 时使用。"
---

# 执行代码变更

## 目的与边界

在固定 Handoff 的设计边界内完成实施候选。它解决“如何在当前技术栈中落实”，不决定“实现什么”或“由谁负责”。

## 所需输入与可信来源

使用固定 Handoff、Code Baseline、实施计划、用户明确工程事实和项目已有工程规范。Solution Specs 裁决责任、Contract、数据与一致性约束。

## 方法

1. 仅修改计划列出的代码位置及其必要直接适配位置，并记录每项变更摘要。
2. 将每项代码、配置、迁移和测试变更映射回对应 Implementation Unit 与设计约束。
3. 保持已确认的 App 边界、Contract、兼容性、安全与数据责任；不以共享存储、隐式依赖或规则复制规避边界。
4. 为可验证行为补充适用测试、迁移检查或工程文档。
5. 无法忠实实施时停止受影响工作，输出具体 Solution 缺口；不得静默改变设计。

## 输出与禁止事项

返回更新后的实施候选、代码位置与实施发现。不得自行确认、形成 Code Result、发布 Artifact、关闭 Feedback 或扩大 Handoff 范围。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
