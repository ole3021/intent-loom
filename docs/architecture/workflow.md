# Workflow 架构

> 范围：Intent Loom 中 `Workflow` 与 `Stage` 的抽象职责、编排关系、运行控制与交接边界。
>
> 本文档定义架构概念与原则，不定义某条业务路径、某个 Stage 的具体步骤，或任何声明文件的字段格式。

Workflow 定义一条完整工作路径：它以有序的 Stage 描述一项工作将经过哪些阶段。Stage 定义这条
路径中的一个受控工作单元：它接收上游 Artifact，完成自身工作与治理，再交接自己的 Stage Artifact。

具体阶段的业务语义、内部步骤和 Artifact 关系由相应阶段文档定义；具体声明格式与当前实现属于
reference 和根目录声明资源的职责。

## Workflow 原则

* **声明式编排**：Workflow 只定义经过哪些 Stage 及其顺序，不直接完成阶段工作。
* **显式顺序**：`stages` 数组是阶段推进的唯一依据；不能依赖 YAML 映射键顺序、宿主行为、文件位置或 Agent 推断。
* **阶段自治**：Workflow 编排阶段交接；每个 Stage 对自己的输入、输出、内部流程与治理负责。
* **受治理交接**：只有通过适用 Gate 并已发布的 Stage Artifact 才能成为下一阶段的依据；Kernel 为其保存 Stage Handoff 追踪元数据。
* **Base 显式依赖**：每个 Stage 拥有自己的 Base；只能读取自己声明的其他 Stage Base，不能隐式全局读取。
* **稳定引用**：Workflow 和 Stage 以稳定身份关联；运行时解析具体资源并固定本次运行的依据。
* **运行分离**：Workflow 和 Stage 是声明；Kernel 控制 Run、状态推进、恢复与持久化。

## Workflow 契约

| 项目 | Workflow 的职责与边界 |
| --- | --- |
| 输入 | 一条工作路径的身份，以及有序的 Stage 引用。 |
| 输出 | 可解析的阶段执行顺序与对应的资源绑定依据。 |
| 不负责 | Stage 内部的语义工作、Artifact 类型定义、Agent 的 Skill/Tool 调用或 Gate 判断。Kernel 统一执行用户澄清、运行状态与恢复。 |
| 交接 | 当前 Stage 的 Artifact 经 Gate 治理并发布后，Kernel 从 Completion Manifest 校验并装载 Artifact，保存 Stage Handoff（来源 Run、Stage、Definition、Manifest 与 Artifact 引用），再交给 `stages` 中的下一 Stage。 |

不同入口意图、目标或治理规则构成不同的 Workflow。Workflow 不是可选分支的容器；当两条路径具有
独立目的时，应将它们声明为独立 Workflow，而不是在同一 Workflow 中混入隐含路由。

```yaml
stages:
  - stage/specification
  - stage/solution
  - stage/implementation
```

Kernel 从索引 `0` 开始，当前 Stage 完成后只执行索引 `+1` 的 Stage。Workflow 不声明反向转移、
跳转或分支，也不会重开已完成 Stage 或自动重跑下游 Stage。

## 声明所有权与运行边界

Workflow 资源层拥有 Workflow/Stage 定义及其契约引用：Workflow 声明有序 Stage 引用，Stage 声明
输入输出槽、Base 与合并契约引用、Step 图和所需治理资源。某个 Stage 专用的作者文档契约则与该
Stage 共置。例如 Specification 的两个具体 Base/Artifact Zod schema 位于
[`workflows/stages/specification/contracts/`](../../workflows/stages/specification/contracts/)，
因为其中的字段、类型、Contract ID 和增量变化含义都属于 Specification，而不是通用 Kernel。

“与 Stage 共置”只表示声明所有权，不表示 Workflow 目录负责运行。这里不得放 YAML 解析、序列化、
校验执行、物化执行框架或 Gate 运行时代码。Kernel 提供 schema 无关的通用机制；Core 是组合边界，
同时依赖 Stage 契约和 Kernel，把具体 schema 及语义函数注入通用机制。允许的方向如下：

```text
Workflow ──references──> Stage declarations/contracts
Core ──imports─────────> Stage contracts
Core ──injects─────────> Kernel generic mechanisms
Kernel ──must not import workflows──────────────────────
```

因此，新增或升级一个 Stage 的业务文档格式时，应在该 Stage 的声明与 schema 中演进，并由 Workflow
显式更新引用、由 Core 更新装配；不能通过在 Kernel 中硬编码具体 Stage 字段实现隐式接线。YAML
是人和 Agent 的主要作者格式，Zod 是具体 Stage 的可执行源契约；JSON Schema 只在宿主需要时从该
源契约投影。版本化 Base YAML 和增量 Artifact YAML 是 Gate 后生成、由 Kernel 装载和持久化的业务
交付物，而不是 `contracts/` 中随源码维护的 schema 文件。

## Stage

Stage 是 Workflow 的组成单元，不是某份业务文档或某次运行的实例。它定义一个阶段如何把输入
Artifact 转化为自己的具名 Stage Artifacts，以及这些输出在何种条件下可以交接。

### Stage 契约

每个 Stage 在抽象上定义：

| 内容 | 职责 |
| --- | --- |
| 输入 | 此阶段接收的具名 Artifact。 |
| 输出 | 此阶段通过治理后可交接的一个或多个具名 Stage Artifact。 |
| Base | `base.ref` 声明本 Stage 独占写入的项目 Base，`base.mergeContractRef` 声明受控合并契约；`baseDependencies` 声明可读取的只读 Base。 |
| Step 图 | 当前 Stage 内必须经过的工作步骤与所需资源；Agent 与 Gate 只在需要它们的 Step 中绑定。 |

Draft 不是独立的输入、输出或交接物。它是当前 Run 中某个具名输出 Artifact 在通过对应 Gate
前的工作状态；通过并发布后，同一 Artifact 成为可交接的 Stage Artifact。Stage Handoff 不是新的
业务 Artifact，而是 Kernel 保存的交接与追踪元数据。

对 Agent Step 而言，`artifactOutputs` 是可选字段。出现时，它列出该 Step 可写入的具名 Stage
输出槽位；省略时，该 Step 不产出 Artifact，只能返回其声明的 Result。

评审 Agent 使用封闭的 `reviewDisposition`：`accepted`、`needsRevision`。用户澄清不是评审结论；
无法得出结论时，Agent 必须省略
`reviewDisposition`，并通过独立的顶层 `clarificationRequest` 提交结构化 Interaction Request。
Kernel 统一挂起、收集回答、形成确认记录，并恢复到 `clarificationOutput.resume` 声明的 Author
Step。澄清子流程不修改任何 Draft，也不拥有任何业务 Artifact。

声明只决定“何时允许或要求交互”；Request/Response 的字段结构由版本化通用契约统一定义。Kernel
把同一契约用于运行时校验、MCP 工具输入和 Agent Work JSON Schema。Interaction Response 被接受后，
每个答案形成一个带稳定 `confirmation/...` 引用的确认记录，供后续 Step 作为可追踪输入使用。

下游 Review 若确认当前 Artifact 与声明的参考 Base 冲突，必须省略 `reviewDisposition` 和
`clarificationRequest`，单独提交版本化顶层 `conflictReport`。Kernel 将 Run 终止为
`conflicted`；该状态不恢复当前 Run、不修改 Base，也不创建任何上游 Run。用户只能另行明确启动新流程。

### Step 图与控制边界

Stage 的 Step 图定义必须经过什么；Kernel 按图推进 Run，并记录状态和治理结果。常规 Review、
澄清与 Gate 路由由 Kernel 根据固定协议统一执行。Step 类型封闭为 `agent`、`interaction` 与
`gate`；不提供通用 Decision 分支。

所有 Stage 共享同一个生命周期边界：`draft → review / clarify → gate → publish → handoff`。
Stage 声明只能在 Draft、Review 与 Gate 区间定义本地步骤和回路；发布与跨 Stage 交接始终由
Kernel 执行。Kernel 同时追加记录 Run 创建、步骤转换、发布、交接与终止事件；Run Record 是当前
状态投影，事件日志用于审计和谱系查询。事件日志是辅助观测记录，不改变已发布 Manifest、Run 状态或
Conflict Report 的权威性；读取时 Kernel 会校验其协议、连续序列和关联 Stage。

`next` 只表示 Step 成功后的默认目标。Adapter 错误、超时、权限不足或基础设施故障等真实执行
错误会由 Kernel 直接把当前 Run 标记为 `failed`，声明不能配置失败路由。宿主提交的 Agent 输出
或澄清回答不符合协议时属于可修正的提交错误，Run 保持在原 `waiting` Step，等待重新提交。

```yaml
base:
  ref: base/solution
  mergeContractRef: kernel.base-merge/provisional-artifact-collection
baseDependencies:
  - base/specification

steps:
  - id: review
    type: agent
    result:
      reviewDisposition: string
      feedback: string
    clarificationOutput:
      resume: form-draft
    review:
      accepted: quality-gate
      needsRevision: form-draft
    conflictOutput:
      enabled: true
    next: quality-gate

  - id: quality-gate
    type: gate
    gateRef: gate/example
    next: complete
```

Review 使用固定结果：`accepted` 沿声明的本地路径继续；`needsRevision` 返回声明的当前 Stage
Author Step。`clarificationRequest` 与任何 `reviewDisposition` 互斥，进入 Kernel 管理的本 Stage
澄清子流程后返回配置的 Author Step。Review Agent 只检查当前 Stage 的输入、输出和完成条件，
不可选择图中的任意路径，也不可修改或重开上游 Stage。

`conflictReport` 是第三种、与前两者互斥的顶层提交。它必须列出原因、受影响的声明 Base 引用与
Artifact、问题和所需用户决定，并直接进入终止状态 `conflicted`。它不是澄清请求，也不是执行失败。

`next` 只表示“当前 Step 成功后继续到哪里”，不表示 Stage 已结束，也不能指向其他 Stage。
`complete` 与 `failed` 才是 Kernel 预定义的 Stage 终止目标，不是普通 Step。进入 `complete` 表示当前
Stage 已成功结束；Kernel 将已验证的输出确认为只读 Stage Artifact，通过固定的受控合并契约产生候选
Base 文档并校验，准备新的不可变 Base 逻辑版本与独立账本条目，最后发布 Completion Manifest。该
Manifest 同时固定本轮 Artifact、精确 Base 快照和下游交接引用；随后才可创建下一 Stage Run。
进入 `failed` 表示执行故障；进入 `conflicted` 表示发现需由用户另启流程处理的知识冲突。两者都不产生正常交接。

### Step 图约束

* Stage 必须声明唯一入口 Step。
* 每个 Step 目标必须引用当前 Stage 中存在的 Step，或 Kernel 预定义的 `complete`、`failed` 终止目标。
* Agent、Gate 与 Interaction Step 使用 `next` 声明成功路径；真实执行故障由 Kernel 直接终止 Run，不能声明失败路径；Gate 的 `verified: false` 由 Kernel 自动返回 Stage 的 `startStep`。
* 任何 Agent Interaction 输出都必须在其 Agent Step 中显式声明；隐式的 `result.interaction` 不属于协议。
* 只有适用 Gate 返回 `verified: true` 时，Gate 的 `next` 才允许进入 `complete`；`verified: false` 自动返回 `startStep`，并在下一份 Author Work 中提供 `gateFeedback`，不能直接完成。
* 当前 Stage 的本地修订循环必须有可达终止路径，并受 Kernel 的迭代限制约束。
* Stage 只能更新 `base.ref`，且只在所有输出 Gate 已验证后由 Kernel 通过固定的 `base.mergeContractRef` 准入并发布；其他 Base 仅能通过 `baseDependencies` 读取。

```mermaid
flowchart LR
    I["当前上游 Artifact"] --> R["Review Step"]
    B["声明且固定的参考 Base"] --> R
    R -->|"clarificationRequest"| C["Kernel 通用澄清子流程"]
    C --> A["Author 修订 Draft"]
    R -->|"needsRevision"| A
    R -->|"accepted"| G["Gate Step"]
    R -->|"conflictReport"| X["conflicted / 终止"]
    A --> R
    G -->|"verified"| M["受控合并候选 + Kernel 准入"]
    G -->|"rejected"| A
    M --> O["Completion Manifest 原子发布"]
    O --> N["Artifact + 固定 Base 快照交接下一 Stage"]
```

## Workflow 与 Run

Workflow 和 Stage 描述结构，不是一次执行本身。每次 Run 在开始时解析并固定所依据的 Workflow、
Stage、Agent、Gate、Artifact schema 与声明可读的 Base 精确版本等资源，形成 Run Definition。继续或重试同一 Run 时，
Kernel 依据同一份 Run Definition 运行，不能静默改换流程结构或资源绑定。

当 Workflow 或 Stage 的定义变化时，新的 Run 使用新的 Run Definition；正在进行或可恢复的 Run
仍遵循其原先固定的定义。

## Workflow 的追踪与变更责任

每次 Run 都应能追溯到所使用的 Workflow、Stage 顺序、资源定义与交接 Artifact。当前 Workflow
中的已完成 Artifact 是后续 Stage 的只读输入；新变化必须通过新的显式 Workflow 输入处理，不在
当前 Run 中传播版本、重开上游 Stage 或自动重跑已完成 Stage。

完整生命周期及项目级语义见[架构总览](./overview.md)；各阶段的具体职责与流程见对应阶段文档。

## 声明校验

Workflow、Stage、Gate、Artifact，以及 Agent 和 Skill 的 front matter 都是受版本约束的声明资源。
Kernel 在解析时拒绝未知字段、非法引用和不完整的 Step 图；只有 Artifact 的 `instanceSchema` 内部仍
遵循 JSON Schema 本身的开放表达能力。这样拼写错误不会被静默忽略，声明扩展也必须先经过明确的协议
版本演进。
