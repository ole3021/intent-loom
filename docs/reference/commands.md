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
| `submit_agent` | `runId`、`stepId`、Agent 输出封装 | 提交当前 Agent 步骤的 Artifact、Result、独立澄清请求或已声明的终止型冲突报告。 |
| `respond` | `runId`、结构化交互回答 | 提交用户明确回答并恢复同一运行。 |
| `status` | `runId` | 读取当前待处理请求或终态。 |

`submit_agent` 的 envelope 只允许 `artifacts`、`result`、已声明时的 `interaction`、Review
声明了 `clarificationOutput` 时的 `clarificationRequest`，以及声明了 `conflictOutput` 时的版本化
`conflictReport`。Artifact 使用 Stage 输出槽位作为键；三类非 Artifact 输出都位于 envelope 顶层，
不属于 `result`。Review 的 `reviewDisposition`、`clarificationRequest` 与 `conflictReport` 互斥。

Interaction 使用版本化的 `intent-loom.interaction-request/v1` 契约。契约唯一来源位于
`kernel/contracts/interaction.ts`；Kernel 由它执行校验，MCP 直接复用同一 Zod Schema，Agent Work
则携带由它生成的 JSON Schema 与示例。选择题字段固定为
`options: [{ label, value }]`，宿主不得改名或用显示文本代替稳定 `value`。

`respond` 使用 `intent-loom.interaction-response/v1`，并按问题 ID 提交 `answers`。Kernel 接受响应后，
会为每项答案持久化一个 `intent-loom.confirmation/v1` 记录；其 `confirmation/...` 引用会随下一份
Agent Work 一起提供。由确认答案形成的 Decision 必须引用该记录，不能改写成 `input-intent`。

## Step 与失败语义

Stage 声明只支持 `agent`、`interaction` 与 `gate` Step。旧 `type: decision`、`onRejected` 和
`onFailure` 字段都会在严格解析时被拒绝，不提供兼容路径。Gate 正常完成但返回 `verified: false`
时，Kernel 固定回到当前 Stage 的 `startStep`，并把本次 Gate 反馈放入下一份 Author Work。

Adapter 错误、超时、权限或基础设施故障属于执行失败，会直接将当前 Run 标记为 `failed`。
Agent 或 Interaction 的无效提交属于协议校验失败；Run 保持在原等待 Step，宿主可以修正后重试。
`conflictReport` 校验成功后，Run 终止为 `conflicted` 并返回持久化报告及路径；不会进入回答等待、
失败路由或上游回滚。正常完成状态返回已发布 Artifact、固定 Base 快照和 Completion Manifest，后者
记录 Artifact/Base 的逻辑版本与摘要、账本记录和下游交接引用。

## 宿主实现标准

每个 IDE 的镜像文件位于根目录 `integrations/<host>/`，只包含该宿主可识别的注册与入口文件。

1. 将 `/intent <operation> <Intent>` 原样转发给 Intent Loom 宿主 Agent。
2. 宿主 Agent 调用 `start`，并只显示 Run ID、当前 Stage、当前 Step 与简短状态。
3. 收到 Agent 工作请求时，使用工作包中的 Agent、Skill、输入、Draft 与提交契约完成当前工作；不得再搜索或推断 Workflow、Stage、Gate 或 Artifact 定义。
4. 收到交互请求时，优先使用宿主原生选择、确认或文本界面；没有原生能力时提供文本降级。
5. 通过 `submit_agent` 或 `respond` 恢复同一 Run，直到 `completed`、`conflicted` 或 `failed`。

宿主不得显示完整 MCP payload、声明路径、JSON Schema、Gate 配置或路由细节；这些属于控制协议。
宿主也不得猜测用户回答、修改 Intent，或自行把 Run 标记为完成。

## 注册与分发

MCP Server 是通用实现，位于 `mcp/intent-mcp.ts`，构建时随 Core 打包。每个 Integration 模板只提供
其 IDE 所需的薄注册文件，例如 OpenCode 的 `opencode.json` 或 Cursor 的 `.cursor/mcp.json`。

当前阶段可以手动复制一个 `integrations/<host>/` 目录到目标项目根目录。未来 Delivery CLI 可按相同
目录镜像安装，并在用户选择的 IDE 配置中注册 `intent-loom-mcp`；不需要为每个 IDE 重写 Kernel、
Workflow 或 MCP Server。
