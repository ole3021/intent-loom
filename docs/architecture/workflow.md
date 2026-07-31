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
* **显式顺序**：阶段顺序必须明确，不能依赖宿主行为、文件位置或 Agent 推断。
* **阶段自治**：Workflow 编排阶段交接；每个 Stage 对自己的输入、输出、内部流程与治理负责。
* **受治理交接**：只有通过适用 Gate 的 Stage Artifact 才能成为下一阶段的依据。
* **稳定引用**：Workflow 和 Stage 以稳定身份关联；运行时解析具体资源并固定本次运行的依据。
* **运行分离**：Workflow 和 Stage 是声明；Kernel 控制 Run、状态推进、恢复与持久化。

## Workflow 契约

| 项目 | Workflow 的职责与边界 |
| --- | --- |
| 输入 | 一条工作路径的身份，以及有序的 Stage 引用。 |
| 输出 | 可解析的阶段执行顺序与对应的资源绑定依据。 |
| 不负责 | Stage 内部的语义工作、用户澄清、Artifact 类型定义、Agent 的 Skill/Tool 调用、Gate 判断或运行状态。 |
| 交接 | 当前 Stage 形成 Stage Artifact 后，才允许进入下一个 Stage。 |

不同入口意图、目标或治理规则构成不同的 Workflow。Workflow 不是可选分支的容器；当两条路径具有
独立目的时，应将它们声明为独立 Workflow，而不是在同一 Workflow 中混入隐含路由。

## Stage

Stage 是 Workflow 的组成单元，不是某份业务文档或某次运行的实例。它定义一个阶段如何把输入
Artifact 转化为自己的具名 Stage Artifacts，以及这些输出在何种条件下可以交接。

### Stage 契约

每个 Stage 在抽象上定义：

| 内容 | 职责 |
| --- | --- |
| 输入 | 此阶段接收的具名 Artifact。 |
| 输出 | 此阶段通过治理后可交接的一个或多个具名 Stage Artifact。 |
| Step 图 | 必须经过的工作步骤、所需资源、条件与回退路径；Agent 与 Gate 只在需要它们的 Step 中绑定。 |

Draft 不是独立的输入、输出或交接物。它是当前 Run 中某个具名输出 Artifact 在通过对应 Gate
前的工作状态；通过后，同一 Artifact 成为可交接的 Stage Artifact。

对 Agent Step 而言，`artifactOutputs` 是可选字段。出现时，它列出该 Step 可写入的具名 Stage
输出槽位；省略时，该 Step 不产出 Artifact，只能返回其声明的 Result。

当 Agent Step 需要触发用户交互时，必须显式声明 `interactionOutput`。它不是最终 Artifact，也不是
普通 Result 字段，而是一个由 Kernel 校验并持久化的结构化 Interaction Request。`requiredWhen` 可将
它绑定到该 Step 已声明的 Result 条件；满足条件却没有有效请求时，Kernel 在 Agent 提交点拒绝该结果。
Interaction Step 只能读取一个已声明且在图中保证先执行的 Agent Interaction 输出。

### Step 图与控制边界

Stage 的 Step 图定义必须经过什么；Kernel 按图推进 Run，并记录状态和治理结果。执行类 Step
在当前步骤内调用所需 Agent、Gate 或交互能力；Decision Step 只根据已经验证的结构化结果选择
已声明的下一步。

所有执行类 Step 只有两种运行结果：成功或失败。`next` 表示成功后的默认目标，`onFailure` 表示
执行错误、超时或权限不足时的目标；失败不承载业务分支含义。宿主提交的 Agent 输出或 Interaction
回答不符合协议时属于可修正的提交错误，Run 保持在原 `waiting` Step，不执行 `onFailure`。业务
分支必须由独立的 Decision Step 读取上游结构化结果决定。

```yaml
steps:
  - id: perform-work
    type: agent
    artifactOutputs: [example]
    result:
      requiresFollowUp: boolean
    interactionOutput:
      requiredWhen: requiresFollowUp == true
    next: decide-next
    onFailure: failed

  - id: decide-next
    type: decision
    sourceStep: perform-work
    cases:
      - when: result.requiresFollowUp == true
        next: follow-up
    default: govern
```

这种分离使 Kernel 只理解固定的运行结果和通用 Step 类型，不需要知道任何阶段业务词。Agent 不可
直接选择图中的任意路径；其输出必须满足当前 Step 的结果契约，Decision Step 才能在已声明的目标
之间分支。

`next` 只表示“当前 Step 成功后继续到哪里”，不表示 Stage 已结束。`complete` 与 `failed` 才是
Kernel 预定义的 Stage 终止目标，不是普通 Step。进入 `complete` 表示当前 Stage 已成功结束；Kernel
将已验证的输出确认为 Stage Artifact，并按 Workflow 交接给下一 Stage。进入 `failed` 表示当前 Stage
未完成且不产生交接；Run 保留失败原因，等待恢复、修订或终止。

### Step 图约束

* Stage 必须声明唯一入口 Step。
* 每个转移目标必须引用当前 Stage 中存在的 Step，或 Kernel 预定义的 `complete`、`failed` 终止目标。
* Agent、Gate 与 Interaction Step 使用 `next` 声明成功路径，使用 `onFailure` 声明失败路径。
* 任何 Agent Interaction 输出都必须在其 Agent Step 中显式声明；隐式的 `result.interaction` 不属于协议。
* Decision Step 只能读取已声明、已验证的上游结果，并只能跳转到已声明目标。
* 只有适用 Gate 的通过结果经由 Decision Step 确认后，才允许进入 `complete`。
* 循环必须有可达终止路径，并受声明的重试或迭代限制约束。

```mermaid
flowchart LR
    I["上游 Stage Artifact"] --> T["执行 Step"]
    T -->|"next"| D["Decision Step"]
    T -->|"onFailure"| X["failed"]
    D --> G["Gate Step"]
    G --> Q["Gate Decision"]
    Q -->|"verified"| O["complete"]
    Q -->|"未通过"| T
    O --> N["Kernel 按 Workflow 交接下一 Stage"]
```

## Workflow 与 Run

Workflow 和 Stage 描述结构，不是一次执行本身。每次 Run 在开始时解析并固定所依据的 Workflow、
Stage、Agent、Gate 与 Artifact schema 等资源，形成 Run Definition。继续或重试同一 Run 时，
Kernel 依据同一份 Run Definition 运行，不能静默改换流程结构或资源绑定。

当 Workflow 或 Stage 的定义变化时，新的 Run 使用新的 Run Definition；正在进行或可恢复的 Run
仍遵循其原先固定的定义。

## Workflow 的追踪与变更责任

每次 Run 都应能追溯到所使用的 Workflow、Stage 顺序、资源定义与交接 Artifact。任何对路径、
阶段契约或已接受事实的变化，都必须形成明确修订，并由受影响的 Stage 重新进入适用的治理流程。

完整生命周期及项目级语义见[架构总览](./overview.md)；各阶段的具体职责与流程见对应阶段文档。

## 声明校验

Workflow、Stage、Gate、Artifact，以及 Agent 和 Skill 的 front matter 都是受版本约束的声明资源。
Kernel 在解析时拒绝未知字段、非法引用和不完整的 Step 图；只有 Artifact 的 `instanceSchema` 内部仍
遵循 JSON Schema 本身的开放表达能力。这样拼写错误不会被静默忽略，声明扩展也必须先经过明确的协议
版本演进。
