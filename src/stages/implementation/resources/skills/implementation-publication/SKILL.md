---
name: implementation-publication
description: "推导并验证引用 Code Result 的 Implementation Artifact 与 Implementation Trace 一致发布候选；在受控发布准备或发布验证时使用。"
---

# 发布 Implementation

## 目的与边界

从已 Confirm 的实施候选和可解析 Code Result 推导一致正式记录。它不形成 Code Result、不决定 Confirm、不直接写入代码库或实现原子发布事务。

## 所需输入与可信来源

使用固定 Solution Handoff、Code Baseline、Confirm 后候选、Code Result、验证结果、Feedback 引用、当前 Trace 与输出 contract。旧工作区状态或未确认摘要不能替代这些输入。

## 方法

1. 验证 Code Result 可解析、可追溯至 Code Baseline，且与已 Confirm 的候选一致。
2. 生成最小 Artifact：只列本次实施工作、代码位置、变更摘要、验证、限制、Feedback 引用与 Code Result。
3. 由 Artifact、代码位置、验证证据、Code Baseline / Code Result 和 Feedback 引用重建 Trace。
4. 检查每项工作均可回链到固定 Solution Handoff，且不存在未处理 `solution_revision_required` 或伪装通过的验证失败。
5. 形成 Artifact 与 Trace 的完整原子发布集合，交给 Stage Publisher / Repository。

## 输出与禁止事项

返回 `publication_candidate_validated`、`semantic_rework_required`、`execution_failed` 或 `cannot_publish`。不得部分发布、修改 Confirm、形成 Code Result、关闭 Feedback、修改运行状态或替代 Publication Transaction。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 确定性检查：[validate-publication-set.js](./scripts/validate-publication-set.js)：从标准输入接收 Artifact JSON，仅检查 Code Baseline / Code Result、Handoff 与工作引用的最小形态。
- 正式对象结构：[Implementation Templates](../../templates/README.md)。
