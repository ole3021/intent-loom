---
name: validation-evidence-review
description: 独立审查 Validation Basis、环境、方法、观察证据与通过结论的充分性。
---

# Validation Evidence Review

## 目的

独立判断候选验证结果是否足以证明固定的业务验收依据。它不重写实现或设计，也不以“技术测试已通过”代替业务验收结论。

## 输入

- 固定 Implementation Handoff、Code Result 和 Validation Basis；
- 验收计划、环境事实、候选观察结果和证据引用；
- 已知限制、排除范围与用户澄清内容。

## 审查维度

- 每项结论是否精确关联 Basis、Implementation Work、Code Result、方法、环境与证据；
- 观察是否真实、可复核且符合待观察结果；
- 范围、限制、跳过项和失败项是否被如实表达；
- 缺口属于验证材料、环境澄清、Implementation 修订还是 Solution 修订。

## 输出

- `revision_requires_validation`、`clarification_required`、`implementation_revision_required`、`solution_revision_required` 或 `ready_for_confirmation`；
- 对应的最小理由、影响范围与证据引用。
