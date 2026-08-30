---
name: cross-app-contract-design
description: "设计或审查跨 App Contract 的语义核心与技术 realization；在 Structure、Design 或 Review 时使用。"
---

# 设计跨 App Contract

## 目的与边界

使跨 App 协作具备明确 provider、consumer、目的、触发、输入、成功、失败、兼容性与安全语义。它不改变上游业务事实，也不替代 owner 的责任。

## 方法

1. 判断协作是否确实跨 App；同 App 内协作不得伪造为跨 App Contract。
2. 明确 provider、consumer、关联 Domain、调用或事件触发、输入事实及成功/失败语义。
3. 在 Design 中选择技术 realization，例如同步调用、异步事件、批处理或其他协议方式，并记录约束与取舍。
4. 确保 consumer 不通过共享存储、直接目录依赖或规则复制绕过 provider。
5. 为每个 Contract 说明兼容性、安全、幂等、一致性与技术验证所需的设计约束。

## 输出

返回结构或详细设计候选、`technical_clarification_needed` 或可行动审查发现；不得直接发布 Contract。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 最小示例：[同步与异步片段](./examples/interaction-options.md)。
- 确定性检查：[validate-contract-links.js](./scripts/validate-contract-links.js)：在形成 Contract 候选后，将 Contract 集合作为 JSON 输入；脚本仅检查协作双方和最小语义字段。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
