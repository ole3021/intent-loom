---
name: validation-handoff-intake
description: 固定并检查 Validation 消费的 Implementation Handoff、Code Result 与 Validation Basis 引用。
---

# Validation Handoff Intake

## 目的

在验证开始、Review 或 Publish 前，确认本次输入可解析、范围固定且足以支持业务验收。它不读取完整上游文档，不以当前工作区替换固定 Code Result，也不补写验收标准。

## 输入

- Published Implementation Artifact 与对应 Trace slice；
- Artifact 固定的 `code_result_ref` 与 `validation_basis`；
- 本次环境输入的可解析引用与非敏感事实摘要。

## 方法

1. 固定 Artifact、Trace slice、Code Result 与 Basis 的精确引用。
2. 检查每项待观察条件至少关联验收依据与 Implementation Work。
3. 检查环境引用可用；环境事实不足时明确提出澄清，不自行假设。
4. 输出可继续验证的最小输入清单，或指出无法开始的缺口。

## 输出

- `validation_handoff_ready`：输入可作为当前 Validation Run 的固定基线；
- `clarification_required`：缺少环境、访问、数据或可解析引用；
- `cannot_proceed`：Implementation Artifact、Code Result 或 Validation Basis 不完整或相互不一致。

确定性引用结构可用 [validate-handoff.js](./scripts/validate-handoff.js) 检查；脚本只校验结构，不裁决业务正确性。
