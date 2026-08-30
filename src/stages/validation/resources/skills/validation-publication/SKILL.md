---
name: validation-publication
description: 检查已 Confirm 的通过验证候选是否满足 Validation Artifact 与 Trace 的发布门禁。
---

# Validation Publication

## 目的

在 Stage Publisher 组装正式发布集合前，检查通过验证候选是否足以形成不可变 Validation Artifact 和可重建 Trace。它不决定是否 Confirm，不写入正式存储，也不替代 Kernel 的事务原语。

## 输入

- 已 Confirm 的 Validation Candidate；
- 固定 Implementation Handoff、Code Result、Validation Basis 与环境引用；
- 全部通过候选结果、证据、限制、Artifact 与 Trace 候选。

## 方法

1. 检查 Confirm 身份、输入引用和范围未变化。
2. 检查每项发布结果均为 `passed`，且有 Basis、方法、观察、环境和证据导航。
3. 检查不存在未处理的 Implementation / Solution Feedback，也未把失败、跳过或阻塞隐藏为通过。
4. 检查 Artifact 与 Trace 对标识、范围、Code Result、结论和引用一致。

## 输出

- `publication_ready`：可交给 Validation Publisher 的正式集合；
- `publication_blocked`：返回缺失或不一致项，由 Stage 流程处理。

确定性字段门禁可用 [validate-publication-set.js](./scripts/validate-publication-set.js) 检查；脚本不执行发布。
