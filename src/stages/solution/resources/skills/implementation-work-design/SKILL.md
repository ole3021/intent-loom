---
name: implementation-work-design
description: "将已确认 Solution 设计拆成可独立交给 Implementation 的工作单元、依赖、完成边界和技术验证要求；在 Design、Review 或发布验证时使用。"
---

# 设计实施工作

## 目的与边界

把设计落实为最小、可实施且可验证的工作单元。它不直接修改代码、不扩大 Handoff 范围，也不承担 Implementation 的代码定位或执行。

## 方法

1. 每个工作单元只承接一个可独立完成的设计目标，并引用受影响的 Solution Spec records。
2. 明确依赖顺序、完成边界、设计不变量与适用的技术验证要求。
3. 识别代码、配置、迁移、测试或工程文档等可能工作类型，但不假定具体文件路径或框架实现。
4. 拆分会导致不一致发布或无法独立验证的过大工作单元；合并只有在同一完成边界不可分时才允许。
5. 对未受影响的系统明确排除，避免下游因便利扩大范围。

## 输出

返回完整工作单元候选及其验证边界，或 `technical_clarification_needed`、`context_stale`、`cannot_proceed`。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
