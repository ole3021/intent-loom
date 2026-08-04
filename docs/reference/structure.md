# 项目结构

> 范围：当前 Intent Loom 仓库中各目录的实际归属与职责。
>
> 本文档描述当前实现，不将构建产物、本地 Run 状态或 IDE 的个人配置视为源码结构。

```text
intent-loom/
├── agents/                         # 可复用 Agent 角色声明
├── commands/                       # 统一的用户命令词与 Workflow 映射
├── packages/
│   ├── core/                       # 唯一发布的 @intent-loom/core 包
│   └── cli/                        # 未来的安装与分发 CLI 包
├── docs/
│   ├── architecture/               # 稳定架构原则与边界
│   ├── reference/                  # 当前实现与可直接使用的协议参考
├── integrations/                   # 各 IDE 的可复制薄适配模板
├── kernel/                         # 私有 Workspace：声明驱动的运行时
├── mcp/                            # 通用本地 MCP Server 源码
├── skills/                         # 可跨 Agent、Stage 复用的能力声明
└── workflows/                      # Workflow 与 Stage 的声明资源
```

## 根目录资源

| 路径 | 职责 |
| --- | --- |
| `agents/` | Agent 的角色、职责、技能组合和执行说明。Agent 不按 Stage 命名，可被多个 Step 复用。 |
| `skills/` | 面向模型的通用能力说明。Skill 不控制流程、不调用工具，也不持有运行状态。 |
| `commands/` | 用户可见命令的唯一语义来源。当前由 `intent.yaml` 映射 `test`、`feat` 操作到 Workflow。 |
| `workflows/` | 声明 Workflow、Stage、Stage Artifact schema 与 Gate；目录表达资源归属，不表达运行时共享范围。 |
| `mcp/` | 本地 MCP 协议服务实现。它是通用 Bridge，构建时由 Core 打包，而不是单独发布。 |
| `integrations/` | 各 IDE 的命令、MCP 注册和 Host Agent 包装器模板；不包含 Kernel、Workflow 或模型实现。 |
| `kernel/` | 私有运行时 Workspace；负责解析声明、创建和恢复 Run、执行 Step 图、持久化状态并运行 Gate。 |
| `packages/` | 面向用户的发布与分发 Package 边界。 |

## Workflow 与 Stage 声明

```text
workflows/
├── intent-test.yaml                # Specification → Solution 宿主集成验证 Workflow
├── feature-specification.yaml      # 当前 feature 命令使用的单阶段 Workflow
├── feature-delivery.yaml           # 多阶段交付路径声明（尚非 Kernel MVP 执行范围）
├── project-evolution.yaml          # 演进路径声明（尚非 Kernel MVP 执行范围）
└── stages/
    ├── specification/
    │   ├── specification.yaml      # 输入、输出、Step 图与资源绑定
    │   ├── artifacts/
    │   │   ├── input-intent.yaml
    │   │   └── output-specification.yaml
    │   ├── contracts/              # Specification Base/Artifact Zod 契约
    │   │   ├── specification-base.schema.ts
    │   │   └── specification-artifact.schema.ts
    │   └── gates/
    │       └── specification.yaml
    └── solution/
        ├── solution.yaml           # 只读 Specification 输入、本地澄清与 Solution 输出
        ├── artifacts/
        └── gates/
```

每个 Stage 是一个完整的声明单元：自身 Stage 定义、Artifact schema 与 Gate 放在同一目录下。
Workflow 的 `stages` 数组是执行顺序的唯一来源；YAML 映射键顺序不参与运行语义。
`sharedArtifacts` 只声明允许读取的稳定输入，不控制推进，也不允许修改已完成 Stage Artifact。

Specification 的 `contracts/` 是 Stage 专用的可执行契约层：两个 `.schema.ts` 文件分别定义 Base
和增量 Artifact 的 Zod schema、类型与可选 JSON Schema 投影。该目录没有重复的 YAML schema 副本，
也没有解析器、物化器、Gate 或其他运行时实现。版本化 Base YAML 与增量 Artifact YAML 是通过 Gate
后创建并由 Kernel 装载、校验、物化和持久化的业务交付物，不是仓库声明资源。现有
`specification.yaml` 的输出槽仍引用 `artifacts/output-specification.yaml`；新增契约由 Core 导出，
但尚未替换这条现有 Workflow 接线。

## Kernel 与 Core

```text
kernel/
├── base/                           # 受控 Base 合并契约注册与快照固定
├── contracts/                      # Interaction 与 Conflict Report 契约
├── core/                           # 共享类型与错误
├── definitions/                    # YAML 解析、严格声明校验与资源解析
├── artifacts/                      # 通用作者文档边界与 Artifact instanceSchema 校验
├── governance/                     # Gate Runner 与 Kernel Rule
├── persistence/                    # Run、Artifact、Base、Manifest、账本与冲突报告持久化
├── ports/                          # Agent 与 Interaction 的运行时边界
├── runtime/                        # Kernel 门面与 Step 图推进
├── testing/                        # 测试替身与夹具支撑
├── tests/                          # Kernel 单元与集成测试
└── simulations/                    # 可控的场景模拟

packages/core/
├── src/                            # 包导出
├── runtime/                        # IntentService、Node CLI 与 Core Runtime 装配
│   └── stages/specification.ts     # 注入 schema、完整性检查与增量物化语义
├── scripts/                        # 打包 Kernel、MCP 与声明资源
└── tests/                          # Core 对外服务测试
```

`kernel/` 是开发时的私有 Workspace，不单独发布。`@intent-loom/core` 是唯一的运行时发布包；它打包
Kernel、`mcp/intent-mcp.ts` 与规范声明资源，并声明 `intent-loom` 与 `intent-loom-mcp` 这两个 Node.js
入口。发布包的最终安装与入口可用性应在发布流程中进行端到端验证。

## IDE 集成模板

```text
integrations/
├── opencode/                       # OpenCode 命令、Host Agent 与 MCP 注册
├── cursor/                         # Cursor 命令与 MCP 注册
├── claude-code/                    # Claude Code 命令与 MCP 注册
├── codex/                          # Codex Skill 入口
└── vscode/                         # 预留的原生扩展目录
```

模板目录只镜像各宿主可识别的文件。它们统一注册 `intent-loom-mcp`，并通过 MCP 的 `start`、
`submit_agent`、`respond`、`status` 工具驱动同一个 Run 协议。具体接口见
[Command、MCP Bridge 与宿主接口](./commands.md)。

## 非源码目录

| 路径 | 含义 | 是否提交 |
| --- | --- | --- |
| `.loom/` | 本地 Run、Artifact、模拟和执行状态。 | 否 |
| `.intent-loom/bases/` | 本地不可变 Base 版本、Completion Manifest 与独立追加式合并账本。 | 否 |
| `.turbo/`、各 Workspace 的 `.turbo/` | Turbo 构建缓存与日志。 | 否 |
| `dist/` | 构建产物。 | 否 |
| `.opencode/` | 当前仓库本地的 OpenCode 验证配置；源码模板位于 `integrations/opencode/`。 | 否 |
| `.vscode/` | 本地编辑器配置。 | 视项目设置而定，不属于 Intent Loom 运行时资源。 |
| `_design/` | 设计过程材料，不属于当前运行时、声明或发布协议。 | 按设计资料管理。 |
