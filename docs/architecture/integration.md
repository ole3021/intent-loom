# IDE 集成架构

> 范围：IDE 如何发现 Intent Loom Command、使用自身模型完成 Agent 工作，并呈现用户交互。

集成层是宿主适配层。它通过项目级 `commands/` 声明解析命令，将请求接入同一套 MCP 与 Kernel Run 协议，并以宿主支持的最佳形式呈现交互。它不拥有 Workflow、Stage、Agent、Gate 或 Artifact 的业务语义。

```text
宿主 Command → Kernel Run → 待处理的 Agent 工作或用户交互 → 宿主执行 → 同一 Run
```

每个宿主必须支持文本交互作为降级方式；具备原生 UI 能力的宿主可以渲染单选、多选或确认控件，但不得改变请求的语义或回答契约。

## 源码组织

```text
integrations/
├── cursor/.cursor/commands/
├── opencode/.opencode/commands/
├── claude-code/.claude/commands/
├── codex/.agents/skills/
└── vscode/                 # 预留的原生扩展位置

mcp/
└── intent-mcp.ts           # 通用本地 MCP 服务器

commands/
└── intent.yaml             # Command 语义的唯一来源
```

各 IDE 的镜像文件只负责暴露并转发 Command，不重复维护 Workflow 映射。它们注册的是 Core 打包后的 `intent-loom-mcp` 本地 MCP 可执行入口，而不是 Bun 或仓库中的 Kernel 源文件。未来的 Delivery CLI 可以把选定的镜像复制或初始化到目标项目；当前不负责自动安装。

## 通用 MCP 与宿主适配

MCP Server 由 Core 一起发布，不单独发布。其通用工具为 `start`、`submit_agent`、`respond` 和 `status`：它们创建或恢复 Run、提交 Agent 输出、提交交互回答并查询状态。IDE 模型只调用 MCP 工具，不以 Shell Command 反复驱动 Kernel。

| 层次 | 归属 | 职责 |
| --- | --- | --- |
| MCP 服务器 | 通用 | 连接 Kernel Run、传递工作请求、校验提交并恢复运行。 |
| 命令语义 | 通用 | 将 `intent test`、`intent feat` 映射到声明的 operation。 |
| MCP 注册 | IDE 专有 | 以该 IDE 的配置格式启动本地 MCP。 |
| 命令文件与宿主 Agent | IDE 专有 | 将斜杠命令转为 MCP 调用，使用 IDE 自己的模型完成 Agent Work。 |
| 交互界面 | IDE 专有 | 用文本或原生控件收集回答。 |

因此，新增 IDE 不需要复制 Workflow、Kernel 或模型提供方实现；只需增加注册与呈现层。

## 进度呈现

宿主应在状态变化时向用户呈现 Run ID、当前阶段、当前步骤以及简洁的自然语言状态，例如“正在形成 Specification 草稿”或“等待你确认范围”。不应展示完整 MCP 载荷、schema、提示词、文件扫描、路由规则或 Gate 配置等内部细节。

## Agent 工作契约

Kernel 到达 Agent Step 时会发出 `intent-loom.agent-work/v2` 请求，而不会直接调用模型。宿主 Agent 使用 IDE 自身模型完成请求，再提交 `intent-loom.agent-output/v1`：

* 产出 Artifact 的步骤，将具名输出放在 `artifacts` 中；每项都必须符合相应的 `instanceSchema`。
* 审查步骤将声明的结构化结果放在 `result` 中。
* 若步骤声明 `interactionOutput`，并且 `requiredWhen` 条件成立，则必须在顶层 `interaction` 字段中提交交互请求；不得把它混入 `result`。

Kernel 会拒绝未声明槽位、缺失的必需输出、格式错误的结果和不符合 schema 的实例，并保持 Run 在当前步骤以便宿主修正。Gate 返回 `verified: false` 时，下一次产出请求会携带 `gateFeedback`。连续三次完全相同的拒绝会结束 Run，避免宿主模型无限重试。

## 交互契约与当前能力

交互请求包含稳定的问题 ID、提示语、问题类型、可选选项和必填标记；回答必须按问题 ID 提交。当前 Specification 阶段仅在语义审查发现信息不足时产生澄清请求：审查步骤创建请求，澄清步骤等待回答，回答后返回草稿形成与复审。

| 能力级别 | 含义 | 当前状态 |
| --- | --- | --- |
| 文本交互 | 将问题显示为文字并收集文字回答。 | Cursor、OpenCode、Claude Code、Codex 镜像采用此方式。 |
| 原生界面 | 使用 IDE 的选择控件、确认框等呈现已声明的问题类型。 | VS Code 目录已预留，尚未实现原生扩展。 |
