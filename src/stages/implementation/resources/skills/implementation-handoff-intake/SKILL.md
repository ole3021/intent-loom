---
name: implementation-handoff-intake
description: "固定 Implementation 消费的 Solution Handoff、Code Baseline 与最小实施范围；在 Prepare、Review 或发布验证前使用。"
---

# 接收 Implementation Handoff

## 目的与边界

将上游 Solution Handoff 与 Code Baseline 整理为可复核的固定实施输入。它不读取 Specification、不扩大设计范围、不修改代码，也不形成 Code Result。

## 所需输入与可信来源

使用 Published Solution Artifact、Artifact 明确列出的精确 Solution Spec revisions、Trace slice、可解析 Code Baseline 与用户明确提供的工程环境事实。

## 方法

1. 解析 Artifact、精确 Spec revisions、Trace slice 与 Code Baseline，确认引用可访问且互相一致。
2. 提取 Implementation Unit、设计不变量、完成边界、依赖与技术验证要求。
3. 将上游范围映射为本次实施允许范围和明确非范围；环境事实只补充实施条件，不改写设计事实。
4. 拒绝 Draft、未固定 revision、未发布 Solution 候选、未受影响 Specs 与仅凭 Trace 推断的额外工作。
5. 形成固定 Handoff Baseline、Code Baseline 与最小实施范围，供后续计划、审查和发布验证使用。

## 输出与禁止事项

返回 `implementation_handoff_ready`、`context_stale` 或 `cannot_proceed`，并提供可解析范围和引用清单；不改变候选或正式对象。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 确定性检查：[validate-handoff.js](./scripts/validate-handoff.js)：在固定输入前，从标准输入接收 JSON，仅检查 Artifact、精确 Specs、Trace 与 Code Baseline 引用形态。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
