# Intent Loom 架构总览

> 范围：项目级原则、生命周期和主要组件的职责边界。具体 Stage 的字段和规则以对应 YAML 声明为准。

Intent Loom 是以 Artifact 为中心的受控工程框架：用户意图经过阶段化处理，形成可审阅、可追踪、可治理的工程事实。声明资源描述允许的结构和关系；Kernel 解析声明并推进 Run；Agent 使用宿主模型完成语义工作；Gate 进行确定性治理。

## 架构原则

* **Artifact-first**：阶段之间以已治理的 Stage Artifact 交接，而不是以聊天上下文或模型记忆交接。
* **Schema 与实例分离**：schema 定义 Artifact 的结构；实例保存某次工作的实际内容。
* **声明与运行分离**：YAML 和 Markdown 声明流程、能力与约束；Kernel、Gate 与宿主运行时执行这些声明。
* **职责边界明确**：Stage 拥有输入、输出和内部步骤；步骤按需绑定 Agent 或 Gate，不能由 Agent 自行改写路径。
* **语义与治理分离**：Agent 负责形成或审查内容；Gate 负责可重复的结构、引用和追踪判断。
* **平台中立**：IDE 只负责 Command 注册、模型调用和交互呈现，不拥有领域规则或流程语义。
* **可追踪的修订**：已接受事实发生变化时，必须回到其所属阶段形成受控修订。

## 生命周期

```text
Specification → Solution → Implementation → Verification → Evolution
```

该链路描述目标架构中的主要交接关系。当前 MVP 只实现了 Specification 阶段的单阶段运行；其余阶段在文档中仍为预留。

| 阶段 | 职责 | 状态 |
| --- | --- | --- |
| Specification | 明确目标、范围、约束和可验证标准。 | 已有 MVP 声明与运行支持 |
| Solution | 在 Specification 约束下形成解决方案。 | 预留 |
| Implementation | 将方案落实为工程变更。 | 预留 |
| Verification | 验证实现满足已接受的事实。 | 预留 |
| Evolution | 基于反馈管理下一轮演进。 | 预留 |

## 通用阶段模型

```mermaid
flowchart LR
    I["输入 Artifact"] --> D["Stage Draft"]
    D --> G["Stage Gate"]
    G -->|"未通过"| D
    G -->|"通过"| A["Stage Artifact"]
    A --> N["下一 Stage"]
```

Draft 是尚未通过适用 Gate 的工作中 Artifact；通过 Gate 后才成为可交接的 Stage Artifact。阶段内部如何形成、审查或修订 Draft，由该阶段的 Step 图声明。

## 核心组件

| 组件 | 职责 | 不负责 |
| --- | --- | --- |
| Workflow | 组合 Stage，定义 Workflow 入口和阶段关系。 | 执行模型调用或治理判断。 |
| Stage | 定义输入、输出、步骤图和控制器。 | 自行推进状态。 |
| Step | 描述一次 Agent、交互、决策或 Gate 工作及其转移。 | 产生未声明的路径。 |
| Artifact schema | 定义 Artifact 实例的结构契约。 | 保存实例或判断内容质量。 |
| Agent / Skill | 为语义工作提供角色说明和可复用能力。 | 改写流程、绕过 Gate 或自行授予权限。 |
| Gate | 组合 Kernel 提供的规则原语，判断 Draft 能否被治理通过。 | 替代用户确认或语义审查。 |
| Kernel / Run | 解析声明、持久化运行、推进 Step 图并校验提交。 | 作出产品或领域判断。 |
| MCP 与宿主适配层 | 将 IDE 模型、Command 和交互界面接入运行协议。 | 复制 Kernel 或 Stage 语义。 |

## 项目语义

| 概念 | 定义 |
| --- | --- |
| Intent | 需要理解、评审或推进的原始目标与上下文，不等同于实现方案。 |
| Artifact | 可识别、可审阅、可追踪的工程记录；可以处于 Draft 或已交接状态。 |
| Stage Artifact | 已通过适用 Gate、可作为下一阶段依据的阶段输出。 |
| Decision | 在明确范围内作出的、可引用的确认或选择。 |
| Evidence | 支持某项标准、Gate 或 Decision 的可审阅材料。 |
| Run | Kernel 控制的一次可追踪、可恢复的工作过程。 |
| Run Definition | Run 开始时固定的已解析输入、声明和规则依据。 |

项目事实只能由明确的 Artifact、引用、Decision 与治理结果建立或修订。聊天记录、提示词、模型记忆和未治理输出不能直接改变这些事实。
