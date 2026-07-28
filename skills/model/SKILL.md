---
name: model
description: 在 Specification 阶段、Clarify 没有关键未决问题时，将已确认业务事实建模为 INT、DOM、必要 FEA 与 DEC 候选。由 Specifier 使用，不生成技术方案、代码或正式 Artifact。
---

# Model

## 职责

Model 将已确认的 Intent、业务事实和约束转化为 Specification 候选：INT、DOM、具有独立
业务规则的 FEA，以及存在真实业务选择时的 DEC。它不解决技术方案问题。

## 使用条件

仅在 Specification（S）阶段由 Specifier 使用。若 Clarify 仍返回关键未决问题，或必需
输入不足，返回 `blocked`，不得以合理猜测继续建模。

## 输入与输出

输入输出交换格式及字段解释见
[`references/input-output.md`](./references/input-output.md)。最小 YAML 示例见：

- [`references/input.example.yaml`](./references/input.example.yaml)
- [`references/output.example.yaml`](./references/output.example.yaml)

这些文件是 Skill 与 Workflow 间的非正式 exchange envelope。候选必须经 Compose、
Diff、Validate、人工 Specification Gate 和 Apply 才能成为正式 Artifact。

## 规则

1. 只把 `confirmed_facts` 建模为业务事实；`assumptions` 和未决问题必须保留其状态。
2. 每项候选内容必须引用其来源事实或已批准 Artifact，保证可追溯。
3. `DOM` 只包含本次范围所需的 Domain、Capability、Entity、Rule、Constraint、
   Assumption、术语和 Acceptance Criteria。
4. 仅当能力拥有独立业务规则和 Acceptance Criteria 时创建 `FEA`；不得按自然语言
   列表机械拆分 Feature。
5. 仅当存在真实业务替代方案、需要人工选择且会产生影响时创建 `DEC`。
6. 不生成 SOL、Contract、ADR、代码、测试、配置或实施计划；不以实现方便反写业务事实。
7. Model 本身不需要申请 Tool、不写文件、不运行命令，也不改变 Workflow 或人工 Gate；
   如需受限上下文，须由 Specifier 在其 Tool capability 范围内申请。

## 完成标准

当输出使 Specifier 能将候选送入 Specification Gate，且通过 Gate 后 Architect 无需猜测
用户目标、业务规则、约束、假设状态或 Acceptance Criteria，即视为完成。
