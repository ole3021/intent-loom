# Solution 阶段

> 范围：Solution 阶段的职责、Artifact 关系、流程与治理规则。它承接已治理的
> Specification，并为 Implementation 提供可严格遵循的技术实现依据。
> 具体字段、Step 图、Agent、Skill 与 Gate 声明以后续版本化声明资源为准。

Solution 不重新定义领域模型、领域边界、产品目标、范围、规则或验收标准。这些事实属于
Specification。Solution 将已确认的 Feature 与 Context 转化为技术实现方案，说明功能如何以
既定架构风格组织到 Package、服务或模块边界中，以及如何由 Implementation 落实为代码。

## 阶段原则

* **忠实承接 Specification**：Solution 只接受 Kernel 发布的 `SpecificationHandover`：回答本轮 Intent 的 Specification Artifact 与同一次发布固定的 Specification Base。缺失事实可在本 Stage 澄清；两者冲突时必须提交终止型 Conflict Report，不修改假设、不回退或重开 Specification。
* **技术设计而非代码实现**：Solution 描述实现设计、变更和技术决策，不产出源代码、函数体、
  测试代码或可执行脚本；文件级组织属于 Implementation。
* **架构由 Skill 提供**：Stage 的流程与治理保持稳定；具体架构风格由可替换 Skill 提供。第一版
  使用六边形架构 Skill，将领域事实映射为应用用例、端口、适配器和依赖方向。
* **默认实践与用户决策分离**：Skill 的默认最佳实践可直接采用并记录依据；会显著影响成本、
  能力、风险、性能、安全、兼容性或用户体验的技术取舍，必须向用户说明候选方案、倾向、
  优势、劣势与影响，确认后才形成 Technical Decision。
* **最小变更**：新增、修改或删除都只落实 Specification 明确的影响和约束。除非 Specification
  明确要求兼容，Solution 不自行补充兼容设计。
* **测试设计可交接**：测试设计由 Specification 的 Acceptance Criteria、Context 的 Verification
  Criteria 与 Solution 的 Plan 共同形成，并作为结构化 Artifact 交接给 Implementation 与
  Verification。

## 阶段契约

| 项目 | Solution 的职责与边界 |
| --- | --- |
| 输入 | 一个已验证的 `SpecificationHandover`（本轮 Artifact、配对的只读 Base、发布摘要）以及 Solution Stage 自己拥有的 Solution Base 快照。 |
| 输出 | 经治理的 Solution Artifact，以及随其交接的一组 Solution Test Artifacts。 |
| 不负责 | 领域设计、领域边界、产品事实、代码或测试代码、文件级组织、交付批次、排期、发布顺序与实施节奏。 |
| 交接 | Solution Artifact 与 Solution Test Artifacts 成为 Implementation 的技术实施依据；Implementation 不重新设计架构或功能组织。 |
| 澄清、修订与冲突 | 缺失事实由 Solution 在本 Stage 澄清；可由现有输入修复的问题由 Solution Author 修订。Specification Artifact 与其 Base 冲突时终止为 `conflicted`，不恢复当前 Run。 |

## Artifact 与 Base

Specification Handover 中的 Artifact 回答“本轮 Intent 变更了什么”；配对的 Specification Base 回答“项目目前已接受的完整产品知识是什么”。Kernel 会校验 Artifact 摘要、Base 摘要和 Completion Manifest 一致，随后才创建 Solution Run；Agent 不得自行替换其中任一部分。

Solution Artifact 回答“本轮 Intent 应采用什么技术方案”；Solution Base 回答“项目目前已接受的
Solution 知识快照是什么”。同理，当前 Specification Artifact 回答本轮 Intent，而只读
Specification Base 汇总此前由 Specification Stage 接受的项目知识。两者用途不同，不能互相替代。

Solution 声明拥有 `base/solution`、固定受控合并契约，并显式只读依赖 `base/specification`。Run
Definition 在创建时固定两份快照的精确逻辑版本/内容摘要和合并契约身份，因此运行中不会看到另一个
Run 刚写入的变化。普通 Stage Agent 只提交本轮 Solution 与 Solution Test Artifact；不能提交 Base
Candidate。全部 Gate 通过后，合并契约根据当前 Solution Base 与两份已验证 Artifact 产出候选文档，
Kernel 独占校验、准入、创建新逻辑版本和账本条目，并通过 Completion Manifest 将 Artifact、新 Base
快照和下游引用一起发布。

如果当前 Specification Artifact 与固定的 Specification Base 冲突，Solution Reviewer 必须提交
版本化 Conflict Report，列出原因、受影响引用与 Artifact、问题和所需用户决定。Kernel 将 Run 标为
`conflicted` 并终止；它不是可恢复澄清，也不是执行失败，更不会自动回到 Specification。用户可稍后
明确启动全新流程。

## Solution Artifact 与 Plan

Solution Artifact 是本轮通过 Gate 的正式技术实施契约。它的追踪关系与 Plan 的内部逻辑信息分离：
Artifact 记录 Plan 与 Feature、Context、Rule、Criterion、Package、服务、模块和测试 Artifact 的
引用关系；Plan 自身只承载关键的技术方案逻辑。

每个 Feature 或 Context 可以产生一条或多条 **Plan**。Plan 是一个可由 Implementation 严格落实的
技术实现方案条目，而不是领域概念、代码文件或交付批次。当前已确认的 Plan 核心信息为：

* **实现设计**：功能在技术上的组织和协作方式。
* **变更**：新增、修改或删除，以及对应的实现影响。
* **决策**：Skill 默认实践或用户确认的技术取舍。

Plan 与 Package、服务、模块边界允许多对多关联；映射目标既可以是已有边界，也可以是 Solution
明确声明需要新增的边界。该映射说明每项功能由何处提供、何处使用以及依赖方向，但不规定文件级
组织。

```text
Specification Feature / Context
              ↓ 一条或多条
             Plan
       ↙       ↓       ↘
Package / 服务 / 模块  Contract  Solution Test Artifact
```

## Solution Test Artifact

每个 Solution Artifact 随附一组 Solution Test Artifacts。`solution-test-design` Skill 根据
Acceptance Criteria、Verification Criteria 与 Plan 生成它们；不生成测试代码。

Solution Test Artifact 是 Implementation 和 Verification 共用的测试参照。每条测试设计固定包含：

* 关联的 Acceptance Criterion 或 Verification Criterion；
* 测试场景；
* 前置条件；
* 操作；
* 预期结果；
* 测试层级。

字段可以为空，但结构保持固定，以支持追踪、Gate 验证和后续执行。删除 Feature 时，测试设计按
Specification 明确的影响更新、删减或删除。

## Agent 与 Skill

第一版使用两个 Agent 和三个 Skill。Gate、用户交互与流程路由属于声明的 Step 图与 Kernel，不属于
Agent 或 Skill。

| Agent | 绑定 Skill | 职责 |
| --- | --- | --- |
| Solution Author | Hexagonal Solution Design、Solution Test Design | 基于当前 Specification Artifact、固定的 Specification Base 与 Solution Base，形成或修订本轮 Draft；不写 Base。 |
| Solution Reviewer | Hexagonal Solution Review | 基于当前 Artifact、声明 Base 与 Draft 进行技术评审或形成终止型冲突报告。 |

| Skill | 职责 |
| --- | --- |
| Hexagonal Solution Design | 以六边形架构形成 Plan，并定义应用用例、端口、适配器、模块职责、契约、工程边界映射与默认技术实践。 |
| Hexagonal Solution Review | 审查 Draft 是否忠实于只读 Specification、符合架构依赖规则，并产生接受、当前 Stage 修订之一，或在无法得出结论时请求本 Stage 用户澄清。 |
| Solution Test Design | 生成结构固定的 Solution Test Artifacts。 |

## 阶段工作流

```mermaid
flowchart LR
    SB["Specification Base（只读固定）"] --> D["形成 Solution Draft"]
    B["Solution Base（所属固定）"] --> D
    S["Specification Artifact"] --> D
    D --> R["技术语义审查"]
    R -->|"clarificationRequest"| U["Kernel 通用澄清子流程"]
    R -->|"needsRevision"| D
    R -->|"accepted"| G["Solution Gate"]
    U --> D
    G -->|"未通过"| D
    G -->|"通过"| A["正式 Solution Artifact 与 Solution Test Artifacts"]
    A --> B2["受控合并候选 + Kernel 准入"]
    B2 --> M["Completion Manifest + 独立账本发布"]
    M --> I["交接至 Implementation"]
```

1. 读取本轮 Specification Artifact，以及 Run Definition 固定的 Specification Base 与 Solution Base。
2. 基于这些只读输入形成本轮 Solution Draft 与 Solution Test Draft；不生成 Base Candidate。
3. Solution Reviewer 只审查本 Stage 的 Specification 输入、Solution 输出和完成条件；不能请求跨 Stage 跳转。
4. 审查结果为可自行修订时，Solution Author 结合反馈修订 Draft；缺失或冲突事实需要用户确认时，
   在 Solution Stage 形成结构化澄清，确认记录随后作为本 Stage 的本地输入。
5. 只有评审通过的 Draft 才进入 Solution Gate。
6. 全部 Gate 通过后，正式生成 Solution Artifact 与 Solution Test Artifacts；固定合并契约只生成候选 Solution Base 文档，Kernel 校验后创建不可变新快照与独立账本条目。Completion Manifest 将它们和下游引用一起发布后，当前 Stage 才完成并交接给 Implementation。

## Gate 与追踪

Solution Gate 不判断技术方案是否“最好”；它只判断是否可安全交接。第一版应复用 Kernel 的
`schema-conformance`、`identity-integrity`、`reference-integrity`、`traceability` 与
`required-relations` 原语。

Gate 至少验证：

* 进入技术范围的 Feature 或 Context 已关联 Plan；
* Plan 的变更、决策与工程边界映射完整且引用有效；
* 外部或跨边界契约有明确的提供者和使用者；
* 每个进入方案范围的 Feature 已关联一个或多个 Solution Test Artifacts，并能追溯到适用标准；
* 实质技术决策已有用户确认；Skill 默认实践保留明确依据与影响。

当前 Workflow 中的 Specification Artifact 不发生版本传播。若产品事实之后发生变化，应以新的
显式 Workflow 输入启动新的工作，不在当前 Solution Run 中重开 Specification 或自动重跑其他 Stage。
