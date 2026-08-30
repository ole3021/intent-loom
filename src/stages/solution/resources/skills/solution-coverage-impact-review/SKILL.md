---
name: solution-coverage-impact-review
description: "审查 Specification 到 Solution 的覆盖、当前设计影响和变更范围；在 Review 或发布验证时使用。"
---

# 审查覆盖与影响

## 目的与边界

确保本次 Solution 候选完整承接固定 Handoff 范围，并且仅修改确实受影响的当前 Solution Specs。它不判断代码是否已实现，也不补写上游业务事实。

## 方法

1. 对每个上游 Domain、Business Object、Requirement、AC 与 XD，检查其在 App-Domain 责任、组件、Contract 或实施工作中的承接结果。
2. 验证每个 active Domain 有且仅有一个 owner，并确认其他 App 的 Role 不绕过 owner。
3. 审查新增、修改、退役和无影响判断是否覆盖现有 Landscape、App 与 App-Domain 设计的真实影响。
4. 检查 Artifact 仅列出受影响 Specs，且每项 revise / retire 与当前 revision 精确匹配。
5. 将覆盖缺口或影响不完整分类为结构、详细设计或发布阻塞发现。

## 输出

返回覆盖/影响审查结果；不得修改候选、路由或正式对象。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 确定性检查：[validate-coverage.js](./scripts/validate-coverage.js)：在输出覆盖结论前，将 coverage 集合作为 JSON 输入；脚本仅检查覆盖或不受影响结论的最小证据。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
