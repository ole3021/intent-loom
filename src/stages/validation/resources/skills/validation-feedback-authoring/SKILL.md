---
name: validation-feedback-authoring
description: 形成并检查回传 Implementation 或 Solution 的独立 Validation Feedback。
---

# Validation Feedback Authoring

## 目的

当固定 Code Result 未满足或无法证明 Validation Basis 时，形成最小、可行动且可关闭的反馈记录。Feedback 只报告证据和所需改变，不修改上游对象，也不进入 Validation Artifact 或 Validation Handoff。

## 输入

- 未满足或无法验证的 Basis、Code Result 与 Implementation Work 引用；
- 环境事实、观察证据、阻塞原因与受影响范围；
- 回传目标：`implementation` 或 `solution`。

## 方法

1. 仅因代码、配置、迁移、测试或技术实现需修订时，目标设为 `implementation`。
2. 仅因验收标准、Solution Contract、App / Domain 责任或设计约束需要改变时，目标设为 `solution`。
3. 明确阻塞和未受影响范围，以及目标 Stage 必须提供的下一份完整 Handoff。
4. 关闭时验证 `resolved` 引用与目标一致；不适用时以理由 `retired`，不允许仅人工改状态。

## 输出

- 独立、版本化的 Validation Feedback；
- 可解析的影响、证据、所需变更和关闭条件。

确定性关闭结构可用 [validate-feedback-resolution.js](./scripts/validate-feedback-resolution.js) 检查。
