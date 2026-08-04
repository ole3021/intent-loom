# Kernel 架构

> 范围：由声明驱动的通用运行时、运行状态持久化，以及其与 Core 发布包的边界。

Kernel 是 Intent Loom 与宿主无关的执行运行时。它解析 Workflow 和 Stage 声明，将解析结果固定为 Run Definition，推进 Step 图，调用运行端口，并持久化结果。它不定义产品语义、Artifact 内容、Agent 指令或 IDE 的模型行为。

## 设计原则

* **声明驱动**：只执行完整且通过严格校验的 Workflow、Stage、Gate、Agent 和 Artifact 声明。
* **定义固定**：Run 创建后依据持久化的 Run Definition 继续执行，不会因源文件被修改而静默改变。
* **Base 快照固定**：Run Definition 同时保存本 Stage 所属 Base 与显式依赖 Base 的精确逻辑版本和内容；运行中不重新读取可变 current 指针。
* **顺序推进**：Kernel 在 Stage 内只沿 `next`、标准 Review 结果和 Gate 结果推进；Stage 完成后只进入 Workflow `stages` 数组的下一个位置。Agent 不能自行选择路径。真实执行故障直接终止当前 Run。
* **澄清与宿主解耦**：Kernel 持久化结构化澄清请求并校验回答，但不依赖某个 IDE 的对话框或控件。
* **宿主驱动模型工作**：Kernel 发出 Agent Work Request，宿主使用自己的模型完成工作后提交结构化结果；Kernel 本身不调用 IDE 模型。
* **语义与治理分离**：Agent 完成语义工作，Gate 执行确定性规则，Kernel 只协调和校验。
* **单一发布包**：`kernel/` 是私有工作区；发布时由 `@intent-loom/core` 打包，不单独发布 npm 包。

## 源码与发布边界

```text
kernel/                 # 私有 Kernel 工作区
mcp/                    # 通用本地 MCP 协议实现
agents/ skills/         # Agent 与 Skill 声明
workflows/ commands/    # Workflow、Stage 与 Command 声明
packages/core/          # 唯一发布的 @intent-loom/core 包
```

Kernel 与 `mcp/` 都参与 Turbo 的构建、类型检查和测试输入。Core 构建时会打包运行时与规范声明资源；目标项目只安装 Core，不需要安装 Bun，也不需要仓库中的 Kernel 源码。发布包的可执行入口使用 Node.js。

## 作者文档运行边界

Kernel 提供通用的作者文档机制，但不拥有任何 Stage 的具体文档契约。当前通用边界接受由上层注入的
Base schema、Artifact schema、初始化函数和物化函数，然后统一装载版本化 YAML 业务文档，完成解析、
序列化与 schema 校验调用，以及“校验 Base 和 Artifact → 调用物化函数 → 再校验结果”的执行顺序。
这些 YAML 是 Gate 后形成的真实业务交付物，不是签入 Stage 目录的合同 schema 副本。Kernel 将契约
ID 和文档内容视为不透明值，不知道 Specification 的 Concept、业务项或 `add`、`modify`、`retire` 含义。

以 Specification 为例，职责按以下方向组合：

```text
Specification Stage contracts (Zod schema declarations)
                         ┐
                         ├──> Core Specification composition ──> public API
Kernel generic runtime ──┘
```

具体 Base/Artifact Zod schema、类型和可选 JSON Schema 投影属于 Specification Stage；版本化 Base
和增量 Artifact YAML 实例属于运行及持久化结果。具体完整性规则
与增量物化语义由 Core 的 Specification 装配实现提供；Kernel 只执行被注入的通用机制。因而 Kernel
不能导入 `workflows/`，也不能登记 `stage/specification/*` 这类具体 Contract ID。若另一个 Stage
采用同样的 YAML 作者边界，它应提供自己的 schema 与物化函数，而不是把其字段或业务规则加入 Kernel。

这条边界也区分两种校验：Zod schema 判断文档形状，注入的语义函数检查跨记录 ID、引用、版本和
状态转换；Kernel 的 Gate/发布流程负责何时执行治理与何时使结果可见。JSON Schema 如有需要，只是
Stage schema 面向特定宿主的生成投影，不替代 Zod 源契约。

## 运行根目录

| 根目录 | 职责 |
| --- | --- |
| `definitionRoot` | 只读的 Command、Workflow、Stage、Agent、Gate、Artifact 与 Skill 声明。 |
| `projectRoot` | 目标项目；`.loom/` 保存 Run、Artifact 与 Conflict Report，`.intent-loom/bases/` 保存受控、版本化 Base 快照、Completion Manifest 和独立合并账本。 |

在仓库开发时两者可以指向同一项目根目录；安装后的 Core 则以包内资源作为 `definitionRoot`，以用户项目作为 `projectRoot`。二者分离可避免将发布资源和用户运行状态混淆。

## 内部组织

```text
kernel/
├── base/          # 受控 Base 合并契约注册与固定
├── artifacts/     # 通用作者文档边界与 Artifact instanceSchema 校验
├── contracts/     # Interaction 与 Conflict Report 版本化契约
├── core/          # 共享类型与错误
├── definitions/   # YAML 解析、严格校验与资源解析
├── runtime/       # Kernel 门面与 Step 图执行器
├── governance/    # Gate 执行器和通用规则注册表
├── persistence/   # Run Definition、Run 与 Artifact 存储
├── ports/         # Agent 与交互端口
├── testing/       # 测试替身
├── tests/
├── simulations/
└── index.ts
```

`testing/` 不属于生产运行时。它通过可控的 Agent 与交互替身验证流程，不代替真实模型或 IDE 实现。

## Run 与步骤结果

```mermaid
flowchart LR
    D["声明资源"] --> PARSE["解析器"]
    I["阶段输入"] --> RD["运行定义"]
    PARSE --> RD
    RD --> RUN["运行"]
    RUN --> STEP["步骤图"]
    STEP --> REVIEW["Review / 澄清"]
    REVIEW --> G["Gate"]
    G -->|"已验证"| A["Stage Artifact"]
    A --> C["受控合并契约产生候选 Base 文档"]
    C --> B["Kernel 校验并准备不可变 Base 与账本"]
    B --> M["最后发布 Completion Manifest"]
    M --> NEXT["Artifact + Base 快照交接"]
    G -->|"未验证"| STEP
    REVIEW -->|"conflictReport"| X["conflicted"]
```

Draft 是当前 Run 中仍可修订的具名阶段输出。审查结论、澄清确认记录与 Gate 结果属于 Run 状态，不写入最终 Artifact。

当到达 Agent Step 时，Kernel 持久化 Agent Work Request，其中包含声明的 Agent、当前输入、Draft、固定的 `ownedBase`、显式声明且固定的 `referenceBases`、Skill 指令、输出 schema、Gate 声明以及提交契约。宿主模型提交 `intent-loom.agent-output/v1` 后，Kernel 校验：

* `artifacts` 是否只包含该步骤声明的输出槽位，且实例符合 `instanceSchema`；
* `result` 是否符合步骤声明的结果结构；
* Review 是否恰好提交一个受支持的 `reviewDisposition`，或单独提交符合版本化 Interaction 契约的顶层 `clarificationRequest`，或单独提交版本化 `conflictReport`；三者不得混合；
* Conflict Report 的 Base 引用和 Artifact 标识是否属于当前 Stage 显式声明的只读依赖与输入/输出。

普通 Stage Agent 不提交 Base Candidate，也不能写 Base。所有当前输出 Gate 都通过后，Kernel 调用 Run Definition 固定的 `stage.base.mergeContractRef`，向它提供当前 Base 快照、已验证 Artifact、Intent 与 Run 上下文；合并契约只返回不透明的候选 Base 文档。未来专用合成 Agent 也只能位于这一候选生成边界内，不能直接写已发布状态。

Kernel 随后校验候选文档和固定的合并契约身份，准备本轮不可变 Artifact、新 Base 逻辑版本、每个 Artifact 对应的追加式合并账本条目和下游 Artifact + Base 引用，最后发布 Completion Manifest。Manifest 是唯一发布点；没有 Manifest 的准备文件对读取器不可见。Artifact、Base 与账本都带逻辑版本或稳定 ID及内容摘要，账本记录来源 Intent/Run、合并器身份、时间与 Manifest，并支持 Base → 来源和 Artifact → Base 反向追溯。Store 同时拒绝未验证 Artifact、输出集合不完整、快照已变化、合并契约不匹配和非所有者 Stage 的 Base 写入。

可修复的提交错误会使 Run 停留在同一 Agent Step。独立的 `clarificationRequest` 会使 Kernel 创建与原 Stage、Draft 和 Review 绑定的通用澄清请求；没有回答时进入 `waiting`，回答校验成功后形成确认记录并恢复 `clarificationOutput.resume` 声明的 Author Step。`conflictReport` 则直接形成终止型 `conflicted` 状态，保存原因、受影响引用与 Artifact、问题和所需决定，不等待回答、不恢复当前 Run。旧 `outcome`、`needsSourceRevision` 与跨 Stage 回流声明都会被明确拒绝。Adapter、权限、超时或基础设施等真实执行故障直接把当前 Run 标记为 `failed`。Gate 连续三次拒绝完全相同的 Draft 和结果时，Kernel 以 `NON_CONVERGING_REVISION` 结束 Run。

## 当前 MVP 边界

* 支持有序多 Stage Workflow；`stages` 数组和持久化的 `stageIndex` 是唯一推进依据，不存在跨 Stage 回流、跳转或分支。
* 上游已完成 Artifact 与其更新后的 Base 快照通过同一 Completion Manifest 固定并一同交接；下游只读取声明的 Base 依赖。澄清、Review 修订和 Gate 反馈都留在当前 Stage，不修改或重开上游 Stage。
* 仅支持 `agent`、`interaction` 和 `gate` 三类 Step；常规审查路由由 Agent Step 的本地 Review 声明处理；Gate 的 `verified: false` 由 Kernel 返回所属 Stage 的 `startStep` 并携带 `gateFeedback`。
* Agent 工作与交互请求按单个 Run 依次持久化；并发宿主请求、静态表单、分布式调度与并发写入尚未实现。
* 文件型 Store 以“不可变准备记录 + Manifest 最后发布”提供协调可见性，并以固定 Base 版本/摘要拒绝陈旧写入；分布式事务、并发写锁、孤立准备文件回收与迁移均不在 MVP 范围内。
* Kernel 所有自有 YAML 声明采用严格解析：未知字段会被拒绝。Artifact `instanceSchema` 中使用 JSON Schema 作为受控的扩展语言。
