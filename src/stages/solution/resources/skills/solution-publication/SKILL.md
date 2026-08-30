---
name: solution-publication
description: "推导并验证 Solution Artifact、受影响 Solution Specs 与 Solution Trace 的一致发布结果；在受控发布准备或发布验证时使用。"
---

# 发布 Solution

## 目的与边界

从已授权候选和当前 Solution 设计推导一致的正式结果，并验证所有引用、revision、快照、实施工作与 Trace。它不决定何时发布、不改变 Confirm，也不实现运行状态、原子写入或并发协调。

## 所需输入与可信来源

使用完整候选、可复核 Confirm、固定 Specification Handoff、当前 Solution Specs、Design Debt Register、当前 Trace 与结果 contract。旧候选、摘要或未固定上游内容不能替代这些输入。

## 方法

1. 以当前 Solution Specs 为基线，计算每个受影响 Landscape、App Spec 与 App-Domain Spec 的发布后结果。
2. 为每个 create / revise / retire 生成符合 contract 的记录级 `previous` / `resulting` 快照，并验证 revision 与当前事实精确一致。
3. 生成最小 Solution Artifact：只列出受影响 Specs、本次实施工作、Handoff 范围、Design Input 与必要交接信息。
4. 由发布后 Solution Specs、Artifact 与 Debt Register 重建 Solution Trace；不得从候选摘要增量猜测索引。
5. 检查 Artifact、Specs 与 Trace 对 ID、revision、状态、引用、owner、Role、Contract 与实施工作导航完全一致。

## 输出与禁止事项

返回 `publication_candidate_validated`、`semantic_rework_required`、`execution_failed` 或 `cannot_publish`。不得部分发布、修改既有 Published Artifact、清除 Confirm、设置工作流状态或定义存储事务。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 确定性检查：[validate-publication-set.js](./scripts/validate-publication-set.js)：在发布验证前，将受影响变更集作为 JSON 输入；脚本仅检查快照形态与发布索引。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
