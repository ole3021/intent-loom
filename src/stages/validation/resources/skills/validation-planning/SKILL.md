---
name: validation-planning
description: 将固定 Validation Basis 转化为最小验收计划、环境准备和证据要求。
---

# Validation Planning

## 目的

把已固定的验收依据变成范围受控、可执行和可审查的验证计划。它只决定如何验证，不改变验证什么，也不扩大到未引用的业务或系统范围。

## 输入

- 固定的 Validation Basis、Code Result 与 Implementation Work 引用；
- 用户或宿主提供的环境、访问、数据与执行条件；
- 已知限制、排除项与必要的 Trace 导航。

## 方法

1. 为每项待观察结果选择适用的验收方法，例如集成、Contract、迁移、端到端、人工验收或运行前检查。
2. 明确最小环境准备、测试数据、访问条件和期望证据。
3. 标记无法满足的环境前置条件，交由 Clarify；不把推测写入计划。
4. 记录范围、排除项和限制，确保每个计划项可回链到 Basis 与 Implementation Work。

## 输出

- 可执行的 Validation Candidate 计划；
- 需要用户提供的环境澄清项；
- 明确的范围、证据和限制说明。
