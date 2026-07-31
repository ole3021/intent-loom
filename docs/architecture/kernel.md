# Kernel 架构

> 范围：由声明驱动的通用运行时、运行状态持久化，以及其与 Core 发布包的边界。

Kernel 是 Intent Loom 与宿主无关的执行运行时。它解析 Workflow 和 Stage 声明，将解析结果固定为 Run Definition，推进 Step 图，调用运行端口，并持久化结果。它不定义产品语义、Artifact 内容、Agent 指令或 IDE 的模型行为。

## 设计原则

* **声明驱动**：只执行完整且通过严格校验的 Workflow、Stage、Gate、Agent 和 Artifact 声明。
* **定义固定**：Run 创建后依据持久化的 Run Definition 继续执行，不会因源文件被修改而静默改变。
* **受控转移**：Kernel 只沿 `next`、`onFailure`、Decision 与 Gate 已声明的边推进；Agent 不能自行选择路径。
* **交互与宿主解耦**：Kernel 持久化结构化交互请求并校验回答，但不依赖某个 IDE 的对话框或控件。
* **宿主驱动模型工作**：Kernel 发出 Agent Work Request，宿主使用自己的模型完成工作后提交结构化结果；Kernel 本身不调用 IDE 模型。
* **语义与治理分离**：Agent 完成语义工作，Gate 执行确定性规则，Kernel 只协调和校验。
* **单一发布包**：`kernel/` 是私有工作区；发布时由 `@intent-loom/core` 打包，不单独发布 npm 包。

## 源码与发布边界

```text
kernel/                 # 私有 Kernel 工作区
mcp/                    # 通用本地 MCP 协议实现
agents/ skills/         # Agent 与 Skill 声明
workflows/ commands/    # Workflow、Stage 与 Command 声明
deliverables/core/      # 唯一发布的 @intent-loom/core 包
```

Kernel 与 `mcp/` 都参与 Turbo 的构建、类型检查和测试输入。Core 构建时会打包运行时与规范声明资源；目标项目只安装 Core，不需要安装 Bun，也不需要仓库中的 Kernel 源码。发布包的可执行入口使用 Node.js。

## 运行根目录

| 根目录 | 职责 |
| --- | --- |
| `definitionRoot` | 只读的 Command、Workflow、Stage、Agent、Gate、Artifact 与 Skill 声明。 |
| `projectRoot` | 目标项目；`.loom/` 中保存 Run 状态和生成的 Artifact 实例。 |

在仓库开发时两者可以指向同一项目根目录；安装后的 Core 则以包内资源作为 `definitionRoot`，以用户项目作为 `projectRoot`。二者分离可避免将发布资源和用户运行状态混淆。

## 内部组织

```text
kernel/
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
    D["声明资源"] --> R["解析器"]
    I["阶段输入"] --> RD["运行定义"]
    R --> RD
    RD --> RUN["运行"]
    RUN --> STEP["步骤图"]
    STEP --> G["Gate"]
    G -->|"已验证"| A["Stage Artifact"]
    G -->|"未验证"| STEP
```

Draft 是当前 Run 中仍可修订的具名阶段输出。审查结论、Decision 结果与 Gate 结果属于 Run 状态，不写入最终 Artifact。

当到达 Agent Step 时，Kernel 持久化 Agent Work Request，其中包含声明的 Agent、当前输入、Draft、Skill 指令、输出 schema、Gate 声明以及提交契约。宿主模型提交 `intent-loom.agent-output/v1` 后，Kernel 校验：

* `artifacts` 是否只包含该步骤声明的输出槽位，且实例符合 `instanceSchema`；
* `result` 是否符合步骤声明的结果结构；
* 若声明了 `interactionOutput` 且 `requiredWhen` 成立，顶层 `interaction` 是否存在且结构有效。

可修复的提交错误会使 Run 停留在同一 Agent Step。Interaction Step 从声明的源步骤读取交互请求；没有回答时进入 `waiting`，回答校验成功后继续执行。Gate 连续三次拒绝完全相同的 Draft 和结果时，Kernel 以 `NON_CONVERGING_REVISION` 结束 Run，防止无效循环。

## 当前 MVP 边界

* 当前仅支持单个线性 Workflow Stage。
* 已支持 `agent`、`interaction`、`decision` 和 `gate` 四类 Step。
* Agent 工作与交互请求按单个 Run 依次持久化；并发宿主请求、静态表单和多阶段交接尚未实现。
* Decision 仅支持安全的标量相等比较。
* 存储为本地文件的原子写入；分布式调度、并发写入、锁、迁移与多阶段调度均不在 MVP 范围内。
* Kernel 所有自有 YAML 声明采用严格解析：未知字段会被拒绝。Artifact `instanceSchema` 中使用 JSON Schema 作为受控的扩展语言。
