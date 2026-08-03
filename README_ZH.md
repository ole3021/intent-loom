# Intent Loom

Intent Loom 是一个面向 AI 辅助软件开发的声明式工程框架与运行时。

它的目标不是让模型直接替代工程判断，而是以渐进发现的方式，帮助团队将用户 项目意图 逐步落实为领域理解、架构决策、实现变更与可交付结果。在整个过程中，系统保留可追踪的 Artifact、Decision 与治理记录；当项目持续演进时，AI 可以依据已经确认的意图、功能设计和工程事实协助开展下一轮迭代。

是让软件的功能、设计与代码始终保持可对照、可阅读、可理解的状态，避免经过多次 AI 辅助迭代后，项目逐渐失去边界、上下文和可维护性。

## 核心理念

* **忠实表达 Intent**：系统应忠实记录用户已经提供或明确确认的目标、约束和上下文；Agent 的推断、假设或技术偏好不能伪装成用户事实。
* **声明式自治 Workflow**：Workflow、Stage、Step、Artifact 与 Gate 以声明资源定义。Kernel 只推进已声明的路径，Agent 不能自行改写路由或绕过治理。
* **Stage Artifact 优先**：阶段之间通过已治理的 Stage Artifact 交接，而不是依赖聊天上下文、提示词或模型记忆。
* **受控项目 Base**：Artifact 回答本轮 Intent；Stage 所属 Base 是固定版本的项目级已接受知识快照。只有 Kernel 能通过 Stage 声明的受控合并契约接纳已验证 Artifact。
* **可追踪的验证**：重要的需求、Decision、Artifact 与 Evidence 应能建立明确关系，使后续方案、代码和验证结果可以追溯其依据。
* **平台中立**：Kernel 不绑定某个 IDE 或模型。不同宿主通过 MCP Bridge 接入同一协议，并使用各自的 Agent、模型和交互界面完成工作。

## 设计理念

### Domain-Driven Design（DDD）

Intent Loom 以业务语言而不是技术方案作为起点。它通过 Intent、Feature、Rule、Context 与 Decision 等概念，逐步提炼对业务有共同理解的领域语言，并在信息充分时形成合适的领域边界。

### Extreme Programming（XP）

Intent Loom 遵循 XP 中的最小承诺、快速反馈和持续改进：只加入当前阶段为了可评审、可追踪和可验证所必需的信息；信息不足时提出澄清，而不是猜测或提前设计。

### Hexagonal Architecture

Intent Loom 在代码实现将业务逻辑与框架 和 基础设施进行拆分，通过 Port 契约完成业务逻辑闭环，并通过 Adapter 完成框架与基础设计和外部服务的真实集成。

## 工程生命周期

Intent Loom 的目标生命周期由五个 Stage 构成，简称 **S-O-L-V-E**：

```text
Specification (S) → Solution (O) → Implementation (L) → Verification (V) → Evolution (E)
```

| Stage | 目标 |
| --- | --- |
| **Specification** | 明确目标、范围、约束、业务规则和可验证标准。 |
| **Solution** | 在 Specification 约束下形成可实施的解决方案。 |
| **Implementation** | 将方案落实为受控的工程变更。 |
| **Verification** | 证明实现满足已接受的 Specification 与 Solution。 |
| **Evolution** | 基于反馈、运行事实和新的 Intent 管理下一轮演进。 |

每个 Stage 从输入 Artifact 和显式声明、固定版本的 Base 依赖开始，在工作中形成 Draft；Draft 只有通过适用 Gate 后，才成为可交接的 Stage Artifact。已验证 Artifact、新的不可变 Base 快照、独立溯源账本条目和下游交接引用通过 Completion Manifest 一起发布。

> **当前状态**：MVP 的集成测试 Workflow 已按顺序执行 Specification 与 Solution。Implementation、Verification 与 Evolution 仍是已声明的总体架构和路线图阶段，尚未形成完整可执行流程。

## 核心概念

| 概念 | 含义 |
| --- | --- |
| **Intent** | 用户希望实现、改善或解决的原始目标与上下文。 |
| **Workflow** | 定义一项工作将经过哪些 Stage 的路径。 |
| **Stage** | 一个受控工作单元，声明输入、输出和内部 Step 图。 |
| **Artifact** | 可识别、可审阅、可追踪的工程记录。 |
| **Base** | Stage 拥有的项目级已接受知识快照，带逻辑版本与内容摘要。 |
| **Completion Manifest** | 将已验证 Artifact、新 Base 快照、溯源账本与下游交接绑定为一个发布单元的记录。 |
| **Draft** | 尚未通过适用 Gate 的工作中 Artifact。 |
| **Gate** | Kernel 执行的确定性治理规则，用于判断 Artifact 能否交接。 |
| **Run** | 一次可追踪、可暂停、可恢复的受控执行过程。 |

## 当前如何使用

完成 IDE 集成后，可以用一个 Intent 启动顺序执行的 Specification → Solution 工作流：

```text
/intent test 设计一个用于管理健身房会员课程和门店营收统计的应用
```

该 Command 启动有序的 Specification → Solution Workflow。任一 Stage 信息不足时都可以暂停澄清，
回答后只恢复该 Stage。Stage 通过审查和 Gate 后，其 Artifact 与精确更新后的 Base 快照成为 `stages`
列表下一位置的只读输入。下游发现 Artifact/Base 冲突时，当前 Run 终止为 `conflicted`，不会回滚或
静默启动另一个流程。

未来的新功能入口将采用同样的表达方式：

```text
/intent feat 支持会员按门店查看月度课程消费和营收汇总
```

> **注意**：当前只有 `/intent test` 可用于端到端验证。`/intent feat` 的 Command 语义已经声明，用于表达未来的新功能入口；完整的多 Stage Feature Workflow 尚未实现，不能视为当前可用功能。

## IDE 与模型

Intent Loom 通过本地 MCP Bridge 与 IDE 集成。IDE 使用自身的 Agent 与模型完成理解、整理和审查等工作；Kernel 负责保存 Run、校验提交并推进已声明的流程。目标项目不需要安装 Bun。

宿主应向用户呈现必要进度，例如 Run ID、当前 Stage、当前 Step 与是否正在等待澄清；内部的路由、Schema、Gate 配置和协议载荷不作为普通对话内容暴露。

## 路线图

* \[ ] 完成各 Stage 的 Artifact、Gate 与执行逻辑设计，并逐步验证其可执行性。
* \[ ] 完善 Kernel 的声明解析、运行恢复、治理与多 Stage 调度能力。
* \[ ] 实现 Solution、Implementation、Verification 与 Evolution Stage。
* \[ ] 完成并发布 `intent-loom` CLI 与相关运行时依赖。
* \[ ] 完成主流 IDE 的集成、安装与交互适配。

## 延伸阅读

* [架构总览](./docs/architecture/overview.md)
* [Command、MCP Bridge 与宿主接口](./docs/reference/commands.md)
* [项目结构](./docs/reference/structure.md)
* [开发与扩展说明](./README_DEV.md)
