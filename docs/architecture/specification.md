# Specification 阶段

> 范围：把用户已提供或确认的 Intent 转化为可审查、可追溯、实现无关的
> Specification 增量，并在 Gate 通过后更新当前 Base、交接至 Solution。

Specification 的正式模型只有一套：**当前 Specification Base** 加上 **本轮增量
Specification Artifact**。字段、YAML 样例和 ID 规则见
[Specification 数据模型](./specification-data-model.md)；Zod schema 是唯一的可执行字段契约。

```mermaid
flowchart LR
  I["Intent 与确认记录"] --> A["Specification Author\n生成增量 Artifact"]
  B["当前 Base（只读）"] --> A
  A --> R["Specification Reviewer"]
  R -->|"需要澄清或修订"| A
  R --> G["Specification Gate"]
  G -->|"拒绝"| A
  G -->|"通过"| M["确定性物化器"]
  B --> M
  M --> N["新的当前 Base"]
  N --> H["Artifact + Base Handover"]
  H --> S["Solution"]
```

## 角色与边界

| 角色 | 负责 | 不负责 |
| --- | --- | --- |
| 用户 | 提供 Intent，回答澄清，确认事实或业务取舍 | 编写 Base、决定技术方案 |
| Author | 读取当前 Base 与确认记录，产出最小增量 Artifact | 直接修改 Base、合并、批准 Gate |
| Reviewer | 检查增量是否忠实、最小、清楚且足以交接 | 猜测用户事实、改变 Artifact、运行 Gate |
| Gate | 执行确定性的结构、引用、状态和影响链校验 | 判断产品取舍是否合理 |
| Materializer / Kernel | 应用已通过的 Artifact，原子发布 Base 与 Handover | 让 Agent 任意重写已接受知识 |
| Solution | 读取固定 Handover：Artifact 理解本轮变化，Base 理解完整事实 | 改写 Specification |

## Base 与 Artifact

Base 是系统维护的**当前**业务知识快照：它保存 Concepts、其 Items、以及 Sources、Decisions
和 Assumptions。Base 不要求作者填写独立版本、时间或 ID；Kernel 负责持久化、并发保护和本次
发布的追踪信息。

Artifact 只表示本轮对该 Base 的变化：

* `intentInputs` 将本轮 Intent 或确认记录变成可引用的输入单元；
* `metadata.sources` 只新增不可变的事实来源。需要更正时新增来源并迁移引用；
* `metadata.decisions` / `assumptions` 新增已确认取舍和待验证前提；
  `decisionChanges` / `assumptionChanges` 对现有记录做最小修改；
* `conceptChanges` 可创建或修订 Concept，并对其 Items 做 `add`、`modify` 或 `retire`；
* 每个业务项或元数据变更都要有 `impact`，连接本轮 Intent、来源和受影响的已有知识。

允许的演进是：Decision 新增、修改或 `superseded`；Assumption 新增、修改、`validated` 或
`invalidated`；Concept 新增或修改名称、摘要、来源；Item 新增、修改或退役。已退役 Item 保留
在 Base 供追溯，不能再次修改。Source 始终不可修改。

## 运行规则

1. Kernel 向 Author 提供原始 Intent、`confirmation/...` 记录和只读当前 Base。
2. Author 将实际使用的输入和确认记录投影为可引用的 `SRC-*` Sources 与 `INI-*` Intent Inputs，
   只输出增量 Artifact，不复制或返回 Base。
3. Reviewer 检查是否有未经证实的推断、过度范围、缺失澄清、无依据的状态改变或非最小修改。
4. Gate 复用 Artifact schema，并校验跨 Base 的 ID、引用、合法状态转换、Source 不可变性、退役
   规则与完整影响链。失败后带反馈回到 Author；Base 不变。
5. Gate 通过后，物化器用固定规则将 Artifact 应用到当前 Base。成功时 Kernel 原子发布 Artifact、
   新当前 Base 和 Handover；任一失败都不更新 Base，也不创建可交接结果。
6. Solution 只能消费同一次发布得到的 Handover，并验证 Artifact 与 Base 的发布摘要一致。

## 阶段原则

* 忠实记录已提供或明确确认的事实，不把 Agent 推断伪装成用户事实。
* 只描述可观察的业务结果、规则、约束和验收标准，不预设 API、数据模型、组件或实现方案。
* 变更保持最小；无法确定的事实通过澄清进入下一轮，而不是靠假设填补。
* 每项变化都能从 Item、Decision 或 Assumption 追溯到本轮 Intent 和证据。

## 验收条件

Specification 完成并可交接，当且仅当：Artifact 已通过 Reviewer 和 Gate；它已确定性地应用为当前
Base；Kernel 已原子发布包含该 Artifact 与该 Base 的 Handover；Solution 可以验证并读取该
Handover。具体多轮样例与字段级说明见[数据模型文档](./specification-data-model.md)。
