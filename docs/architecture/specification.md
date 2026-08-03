# Specification 阶段

> 范围：Specification 阶段的 Artifact 关系、转换与验证规则。它是总体生命周期的第一个
> 阶段，并遵循 [架构总览](./overview.md) 中的项目级语义、通用架构和五阶段交接关系。
> Artifact 的精确类型声明以 [输入 Intent](../../workflows/stages/specification/artifacts/input-intent.yaml)
> 与 [输出 Specification](../../workflows/stages/specification/artifacts/output-specification.yaml) schema 为准。

Specification 阶段将用户已提供或明确确认的 Intent，形成实现方式无关、可评审、可追踪且
可验证的 Specification Draft。通过语义审查与 Gate 后，Draft 形成 Specification Artifact；它们
明确后续阶段需要达成的结果、范围与约束，但不预设解决方案或实现方式。

## 阶段原则

* **忠实表达意图**：忠实表达用户已提供或明确确认的目标、约束、偏好与上下文；不得把
  Agent 推断、技术方案或未经确认的假设伪装为用户事实。
* **最小承诺**：只增加使内容可评审、可追踪与可验证所必需的语义结构；不擅自
  扩展需求、范围、约束、优先级或实现方向。这与极限编程避免提前设计和过度构建的精神一致。
* **显式处理不确定性**：信息不足、含义歧义或存在冲突时，形成明确的澄清问题；不得猜测、
  静默省略，或自行把不确定事项提升为决策。
* **保持实现无关**：描述用户可观察的结果、业务规则与验证标准，不规定 API、
  数据库、组件、协议或部署方式。
* **可追踪的验证**：每项需求和规则都必须可以追溯到输入或明确确认，并由相应的
  Acceptance 或 Verification Criterion 覆盖。

## 阶段契约

| 项目 | Specification 的职责与边界 |
| --- | --- |
| 输入 | 用户原始 Intent、提供的引用与附件，以及用户明确确认的澄清和决策；其类型由 [输入 Intent](../../workflows/stages/specification/artifacts/input-intent.yaml) 定义。 |
| 输出 | 一个 [输出 Specification](../../workflows/stages/specification/artifacts/output-specification.yaml)，内部包含 Intent、Feature、Context、Decision 与 Evidence 组件，并承载必要的 Criteria、追踪关系和用户明确提出的交付形式约束。 |
| 不负责 | Solution 架构或 DDD 领域模型；交付形式的技术实现；API、数据库、组件、协议、部署与代码结构；代码、测试实现、测试工具或最终证据；以及其他四个阶段的 Artifact 生成与持久化。 |
| 交接 | 通过 Gate 后形成的 Specification Artifact 成为 Solution 的只读输入。后续阶段不得修改或重开本次 Specification。 |

## 阶段工作流

下图将 Specification Stage 的 Step 图与 Kernel 的统一完成语义放在同一视图中：Step 的路由以
Stage 声明为准；正式 Artifact 的发布、Base 快照和交接由 Kernel 负责。

```mermaid
flowchart LR
    I["输入意图"] --> D["形成草稿"]
    D --> R["语义与完整性审查"]
    D -. "失败" .-> X["失败"]
    R -->|"澄清"| C["Kernel 通用澄清子流程"]
    C --> D
    R -->|"通过"| G["质量 Gate"]
    R -. "失败" .-> X
    G -->|"未通过"| D
    G -->|"通过"| A["正式 Specification Artifact"]
    A --> B["受控合并候选 + Kernel 准入"]
    B --> M["Completion Manifest + 独立账本发布"]
    M --> H["完成"]
    G -. "失败" .-> X
    H --> S["交接至 Solution"]
```

阶段从可信输入开始，形成可审阅的 Specification Draft。审查通过 `reviewDisposition` 表达结论，
或通过与结论互斥的 `clarificationRequest` 请求用户事实；Kernel 统一处理澄清、保存确认记录并恢复到
Author。Gate 通过或拒绝由 Kernel 直接路由。进入 `complete`
后，固定合并契约根据已验证输出产生候选 Specification Base 文档；Kernel 校验后创建不可变 Base
快照与独立账本条目，并以 Completion Manifest 同时发布 Artifact、Base 和下游引用，再依 Workflow
交接给 Solution。

## 澄清与治理

语义审查与 Gate 解决不同问题：

| 环节 | 解决的问题 | 推进规则 |
| --- | --- | --- |
| 语义与完整性审查 | 内容是否存在歧义、冲突、重复、范围缺失或不可验证的标准；并核对 Intent、Feature、Context、Rule、Decision、Evidence 与 Criteria 的完整性和关联。 | 存在问题时必须形成可回答的澄清问题，不能继续推测。 |
| 用户澄清 | 用户如何确认事实、选择或边界。 | 语义审查形成结构化问题；宿主可呈现为文本或支持的选择控件。回答成为新的可追溯输入，并触发重新整理与审查。 |
| Gate 治理 | 结果是否满足确定性的结构、引用、追踪与状态规则。 | 未通过时把 Gate Result 返回给下一轮 Draft 工作；通过后才可交接。 |

Draft 的具名输出值必须直接符合 Specification Artifact 的 `instanceSchema`。Artifact 定义本身的
`schemaVersion`、`id`、`kind`、`components` 和 `instanceSchema` 是 schema 资源元数据，不得作为
Draft 包装层提交。Kernel 在 Agent 提交边界拒绝结构错误并保持同一步骤可重试；若相同 Draft 与
相同 Gate 拒绝连续出现三次，则以 `NON_CONVERGING_REVISION` 结束，避免无反馈循环。

`specification-completeness-review` Skill 由 Specification Reviewer 调用。它只检查领域与产品事实是否足以交接给 Solution，不进行任何技术设计或技术选型。

语义与完整性审查不能替代 Gate，Gate 也不能替代用户对意图和取舍的确认。二者共同保证：
Specification 既忠实于用户意图，也具备后续阶段可依赖的工程一致性。

## Specification 的追踪与变更责任

Specification 是后续阶段理解产品意图、范围、规则与标准的依据。Solution、Implementation 和
Verification 的结果都应能追溯到相应的 Specification Artifact，从而明确每项方案、变更与
证据服务于什么已确认的目标。

当前 Workflow 中不得为了适配方案、实现或测试而改变已接受的 Specification 事实。后续 Stage
发现缺失或冲突时在自己的 Stage 内澄清并记录确认，不修改本次 Specification；真正的新产品变更
以新的显式 Workflow 输入处理。

这一责任用于防止需求漂移，并为每次变化保留明确的来源与边界。MVP 不定义跨阶段版本传播、
自动重跑或上游 Artifact 修订协议。
