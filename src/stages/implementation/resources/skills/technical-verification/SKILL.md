---
name: technical-verification
description: "组织并记录与 Implementation Unit 对应的构建、静态检查、测试、迁移、安全、性能与兼容性技术验证；在 Verify 或 Review 时使用。"
---

# 验证 Implementation

## 目的与边界

证明实施候选在技术层面已按设计完成。它不替代业务验收、生产部署或运行验证，也不把无法执行的检查表述为通过。

## 所需输入与可信来源

使用实施计划、当前实施候选、Code Baseline、可用工程环境和 Handoff 中声明的完成边界与验证要求。

## 方法

1. 按适用性选择构建、类型检查、格式化、静态分析、单元、集成、Contract、迁移、安全、性能与兼容性检查。
2. 将每项验证映射到 Implementation Unit 或代码位置，记录类型、范围、结果、证据引用和限制。
3. 对失败项提供可行动实施修订发现；对缺权限、缺环境或不可自动化验证，记录 `limited` 或 `skipped` 与原因。
4. 确认验证结果对应当前候选，而非旧 Code Baseline 或不相关工作区状态。

## 输出与禁止事项

返回技术验证结果与限制。不得修改代码、设计、Confirm、Code Result、Artifact 或运行状态。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
