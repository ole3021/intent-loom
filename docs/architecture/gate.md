# Gate 架构

> 范围：Intent Loom 中 `Gate` 的职责、Kernel Rule 原语、阶段 Gate 的组合方式与验证结果边界。
>
> Gate 决定一个 Stage 输出是否满足确定性的交接条件；它不替代语义审查、用户确认或后续阶段的设计判断。

Gate 是由 Kernel 执行的治理声明。每个 Gate 选择适用的通用 Rule，并为当前 Stage 提供必要的
配置。Kernel 负责解析、执行与汇总 Rule Result；Gate 负责说明当前阶段需要验证什么。

Gate、Rule binding 与 Rule-specific config 都是严格声明。Kernel 会拒绝未知字段；每个通用 Rule
定义自己允许的配置键。配置错误会在解析 Run Definition 时失败，而不是在运行到 Gate 时被静默忽略。

## Gate 原则

- **确定性**：相同的输入、Run Definition 与 Gate 声明必须产生相同结果。
- **组合优先**：Gate 组合 Kernel 已注册的 Rule，而不在声明中嵌入新的执行逻辑。
- **阶段配置**：Rule 的实现保持通用；允许的来源、必需关系和适用对象由 Gate 配置。
- **结果分离**：Gate Result 是 Run 中的治理记录，不是 Stage Output Artifact 的字段。
- **交接受限**：只有 Gate Result 为 `verified` 的输出才能使 Stage 进入 `complete`。

## Gate 契约

| 项目 | Gate 的职责与边界 |
| --- | --- |
| 输入 | 当前 Stage 的 Draft、适用 Artifact schema、Run Definition 与 Rule 配置。 |
| 输出 | 每条 Rule 的 Rule Result，以及汇总的 `verified` 结论和可审阅的原因。 |
| 不负责 | 判断 Intent 是否合理、补全缺失产品语义、替代用户确认、决定技术方案。 |
| 交接 | `verified: true` 沿 Gate Step 的 `next` 继续，可进入 `complete`；`verified: false` 由 Kernel 自动返回所属 Stage 的 `startStep`，并把 Gate Result 作为下一份 Author Work 的 `gateFeedback`。 |

## Kernel 通用 Rule 原语

Kernel 提供以下稳定的 Rule 类型与执行语义。它们是可复用的验证原语，而不是每个 Gate 都必须使用的
固定清单。

| Rule | 验证内容 | Gate 可配置内容 |
| --- | --- | --- |
| `schema-conformance` | Artifact 是否符合其完整 `instanceSchema`，包括嵌套字段、必填项与未知字段约束。 | 适用的 Artifact schema。 |
| `identity-integrity` | 必需身份是否存在、唯一且符合声明约束。 | 参与检查的组件范围。 |
| `reference-integrity` | 引用是否存在、可解析且类型兼容。 | 允许或要求的引用关系。 |
| `traceability` | 必需对象是否可沿声明关系追溯到允许来源。 | 必需对象、允许来源与关系路径。 |
| `required-relations` | 必需对象之间的关系是否存在并满足基数或类型约束。 | 主体、关系、目标与适用范围。 |

Specification 还需要一组由 Core 注册、但不由 Kernel 硬编码字段的阶段语义 Rule：它校验增量
Artifact 能否应用到当前 Base。例如新旧 ID 不重复、引用可在 Base 或本轮新增记录中解析、退役 Item
不可修改、Source 只新增、Decision/Assumption 状态转换合法，以及每个操作都带完整影响链。该 Rule
的输入是已固定的当前 Base 与 Artifact；它通过后才允许物化器更新 Base。语义审查仍负责判断内容
是否忠实于用户意图，不能用此 Rule 代替。

当新的阶段需求不能由这些原语表达时，应新增一个经过注册的 Rule 类型及其 Kernel 执行器；Gate 仍只
引用该 Rule 并提供配置。不得在单个 Gate 中写入不可验证的任意脚本或业务代码。

## Gate 组合

一个 Stage Gate 从适用的 Artifact schema 开始，再选择最小必要的 Rule 组合。例如：

```yaml
appliesTo:
  stageRef: stage/example
  output: example
rules:
  - ruleRef: kernel.rule/schema-conformance
  - ruleRef: kernel.rule/identity-integrity
  - ruleRef: kernel.rule/traceability
    config:
      sources: [input-intent, decision]
  - ruleRef: kernel.rule/required-relations
    config:
      requirements:
        - subject: feature
          relation: acceptance-criterion
```

同一 Rule 可以被多个 Stage 使用，但每个 Gate 的配置独立。这样 Solution、Implementation、
Verification 与 Evolution 可复用 Kernel 的验证机制，而不继承 Specification 的产品语义。

## Kernel 前置条件

以下内容是 Kernel 的通用运行前置条件，不应重复声明为 Gate Rule：当前 Run 与 Stage 绑定有效、
所需输入存在、Step 图已合法解析、当前具名 Draft 输出属于本次 Run，以及 Gate 的输出槽绑定、
引用与配置可解析。

这些条件不满足时，Gate Step 属于真实执行失败，Kernel 直接把当前 Run 标记为 `failed`；它不产生
`verified: false` 的正常 Gate Result，也不存在可声明的失败路由。

Artifact-producing Agent 的提交会先使用同一 `instanceSchema` 做边界校验。结构错误属于可修正的
Agent submission，不必经过语义审查才发现。Gate 中的 `schema-conformance` 仍作为持久化 Draft
和治理执行的纵深校验；引用、追踪和必需关系等跨对象规则继续由后续 Rule 判断。

## Artifact Schema 与校验器

Artifact 的 `instanceSchema` 使用标准 JSON Schema Draft 2020-12，描述实际 Artifact 实例的
详细结构：字段、类型、必填项、数组、未知字段约束和内部结构引用。它是声明式数据，不包含某个
Stage 专有的 Gate 判断逻辑。

Kernel 使用 Ajv 执行 `instanceSchema`：在解析声明时编译并校验 Schema 与 `instanceExample`，在
Agent 提交时校验 Artifact 实例，并由 `schema-conformance` Rule 在 Gate 中复用相同结构契约。
Schema 负责“结构是否合法”；Gate 负责“这次实际产物是否可交接”。

Zod 用于 MCP、CLI 等固定程序接口的输入校验，例如启动 Run、提交 Agent Work 和提交 Interaction
回答。它不替代 Artifact 的 JSON Schema：Artifact schema 必须能作为声明资源被动态解析、随 Agent
Work Package 传递，并供不同 Stage 与宿主复用。当前不引入自定义 Schema DSL；若未来出现稳定、重复
的 Schema 片段，再在不改变 JSON Schema 作为最终执行契约的前提下抽象其作者体验。

## Rule Result 与 Gate Result

每个 Rule 产生自己的结果与原因。Kernel 汇总所有 Rule Result：所有适用 Rule 都满足时，Gate Result
为 `verified: true`；任一 Rule 未满足时为 `verified: false`。Rule 未能执行、配置无效或结果无法
解析属于 Gate Step 的运行失败，而不是业务分支。

完整的 Workflow 与 Stage 图模型见[Workflow 架构](./workflow.md)；项目级组件职责见
[架构总览](./overview.md)。
