# Command 与宿主接口

> 范围：当前 Intent Loom Command、MCP Bridge 与 IDE 宿主适配的实现参考。
>
> 本文档记录当前可执行协议；Workflow、Stage、Artifact 与 Gate 的架构原则见 `architecture/`。

## 设计原则

- **Command 语义只有一个来源**：`commands/intent.yaml` 定义稳定命令词、操作名与 Workflow 映射。
- **宿主只负责呈现与转发**：IDE 的斜杠命令或 Agent 包装器不复制 Workflow、Stage、Gate 或 Artifact 语义。
- **MCP 是统一 Bridge**：IDE Agent 通过本地 `intent-loom-mcp` 调用 Core；不通过 Shell、Bun 或
  Kernel 源码驱动 Run。
- **模型属于宿主**：Kernel 只返回 Agent 工作请求或交互请求；实际模型调用由 IDE 的 Agent
  完成，再通过 MCP 提交结构化结果。
- **协议优先于宿主差异**：每个 IDE 只适配自己的命令注册、MCP 注册与交互 UI；Run 协议保持一致。

## 命令声明

当前命令声明位于 [commands/intent.yaml](../../commands/intent.yaml)：

| 用户 Command | 操作 | 当前 Workflow | 用途 |
| --- | --- | --- | --- |
| `/intent test <Intent>` | `test` | `workflow/intent-test` | 验证宿主命令、Agent Work、澄清交互与 Specification 最小闭环。 |
| `/intent feat <Intent>` | `feat` | `workflow/feature-specification` | 将新功能 Intent 推进至 Specification Artifact。 |

Command 文件只声明操作到 Workflow 的映射。它不定义 Step、不决定路由，也不携带 IDE 专有配置。

## 当前 MCP Bridge

```text
IDE 命令
  → IDE 的 Intent Loom 宿主 Agent
  → 本地 MCP：intent-loom-mcp
  → Core 的 IntentService
  → Kernel Run
  → Agent 工作请求 / 交互请求 / 完成结果
  → IDE Agent 或界面向同一 MCP 提交结果
```

`intent-loom-mcp` 是由 `@intent-loom/core` 随包提供的本地 Node.js 可执行程序。它不调用模型，
不读取宿主的隐藏上下文，不决定下一步，也不允许宿主绕过已声明的 Gate 或 Interaction。

Core 还提供 `intent-loom` CLI。它使用同一 `IntentService` 和同一协议，主要用于本地诊断、自动化
或不支持 MCP 的宿主；IDE 集成的正常执行路径应优先使用 MCP。

## MCP 工具契约

MCP Server 的规范工具名为 `start`、`submit_agent`、`respond` 与 `status`。IDE 通常会以注册名添加
前缀；例如服务器注册名为 `intentloom` 时，宿主可显示为 `intentloom_start`、
`intentloom_submit_agent`、`intentloom_respond` 与 `intentloom_status`。

| 工具 | 输入 | 作用 |
| --- | --- | --- |
| `start` | `operation`、原始 `intent` | 启动声明的 Workflow，返回下一项待处理工作或终态。 |
| `submit_agent` | `runId`、`stepId`、Agent 输出封装 | 提交当前 Agent 步骤的 Artifact、Result 和可选交互请求。 |
| `respond` | `runId`、结构化交互回答 | 提交用户明确回答并恢复同一运行。 |
| `status` | `runId` | 读取当前待处理请求或终态。 |

`submit_agent` 的 envelope 只允许 `artifacts`、`result` 与已声明时的 `interaction`。Artifact 使用
Stage 输出槽位作为键；`interaction` 位于 envelope 顶层，不属于 `result`。

## 宿主实现标准

每个 IDE 的镜像文件位于根目录 `integrations/<host>/`，只包含该宿主可识别的注册与入口文件。

1. 将 `/intent <operation> <Intent>` 原样转发给 Intent Loom 宿主 Agent。
2. 宿主 Agent 调用 `start`，并只显示 Run ID、当前 Stage、当前 Step 与简短状态。
3. 收到 Agent 工作请求时，使用工作包中的 Agent、Skill、输入、Draft 与提交契约完成当前工作；不得再搜索或推断 Workflow、Stage、Gate 或 Artifact 定义。
4. 收到交互请求时，优先使用宿主原生选择、确认或文本界面；没有原生能力时提供文本降级。
5. 通过 `submit_agent` 或 `respond` 恢复同一 Run，直到完成或失败。

宿主不得显示完整 MCP payload、声明路径、JSON Schema、Gate 配置或路由细节；这些属于控制协议。
宿主也不得猜测用户回答、修改 Intent，或自行把 Run 标记为完成。

## 注册与分发

MCP Server 是通用实现，位于 `mcp/intent-mcp.ts`，构建时随 Core 打包。每个 Integration 模板只提供
其 IDE 所需的薄注册文件，例如 OpenCode 的 `opencode.json` 或 Cursor 的 `.cursor/mcp.json`。

当前阶段可以手动复制一个 `integrations/<host>/` 目录到目标项目根目录。未来 Delivery CLI 可按相同
目录镜像安装，并在用户选择的 IDE 配置中注册 `intent-loom-mcp`；不需要为每个 IDE 重写 Kernel、
Workflow 或 MCP Server。
