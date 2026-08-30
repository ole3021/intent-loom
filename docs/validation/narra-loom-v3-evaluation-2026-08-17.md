# Narra Loom — Intent Loom v3 独立验证报告

- 验证编号：`narra-loom-v3-evaluation-2026-08-17`
- 参考项目：`/Users/ole3021/ole3021/narra-loom`
- 被验证系统：`/Users/ole3021/ole3021/intent-loom`
- 实验目录：`evaluations/narra-loom-v3-2026-08-17`
- 验证日期：2026-08-17
- 状态：完成

## 1. 结论摘要

本次实验完整跑通了 Intent Loom v3 的 Specification → Solution →
Implementation → Validation 四个真实 Workflow，包括 Host Agent 交互、修订、人工确认、
Code Result、正式发布事务、Artifact、Trace 和 Handoff。

结论不是“全量通过”，而是：

1. **v3 的主流程和不可变发布机制可工作。** 四个 Stage 均成功完成并发布正式 Artifact。
2. **模拟 Intent 的核心业务切片可执行。** 生成代码的 strict typecheck、9 项实现测试，
   以及独立构造的 8 项业务验收、26 个断言均通过。
3. **生成结果没有达到 narra-loom 全功能等价。** 15 项独立参考能力中，1 项完整覆盖、
   10 项部分覆盖、4 项未覆盖；这符合“不要求实现相同”的前提，但不能称为参考项目替代品。
4. **完整模拟 Intent 也尚未全部满足。** Solution 明确要求独立 `GuardPort`，生成实现没有
   实现；“标准机器接口”被弱化为 transport-independent Facade，没有真实 Streamable HTTP
   MCP 互操作证据。
5. **Validation 当前存在假绿风险。** Validation Candidate 可以缩小上游 Validation Basis，
   然后对缩小后的范围发布全部通过 Artifact。本次正式 Validation Artifact 只证明其中的
   核心切片，不能证明整个 Intent 已通过。
6. **本次发现并修复了两个 Intent Loom 实现问题。** Implementation 确认步骤的自引用会阻断
   流程；多个 Agent 文档声明的状态名与 Stage 实际 contract 不一致。两类问题均已修正。
7. **参考项目整体实现质量较高，但存在一个生产配置偏差。** Cloudflare Worker 的生产装配
   固定使用 `LocalAIProvider`，与设计和部署文档要求的 MiniMax 生产 Provider 不一致。

因此，当前 v3 适合作为“可追踪、可确认、可发布的阶段执行骨架”，但在把 Validation
作为完整业务放行门禁前，必须先解决上游 Basis 不可缩减、Artifact 引用歧义和端到端契约测试问题。

## 2. 验证原则与隔离方式

1. 先从参考项目的代码、测试、运行配置和公开入口重建独立事实基线。
2. 在生成四阶段完成前，不读取参考项目 `.source/` 中的 Specification、Architecture 或 ADR。
3. 模拟 Intent 独立构造，不复制 narra-loom 的现成规格、方案或代码结构。
4. 生成实现使用独立名称 `voyage-canvas`、独立协议版本和独立目录。
5. Validation 测试依据预先冻结的独立事实基线，不依据生成 Specification 反推断言。
6. 四个阶段使用 Intent Loom v3 的真实 Workflow，而不是手工伪造最终目录。
7. 参考项目保持只读；所有实验、证据和修复只写入 intent-loom。

独立事实基线见：
`evaluations/narra-loom-v3-2026-08-17/baseline/independent-functional-baseline.md`。

## 3. 参考项目独立基线

验证开始时：

- narra-loom 无 tracked 修改；已有的 `.codex-backups/` 与
  `.github/workflows/intent-loom/` 未跟踪辅助文件早于本次验证且未被修改；
- `bun run typecheck` 通过；
- `bun test` 通过 140 项测试、0 失败、939 个断言；
- 代码采用 Protocol/Application/Ports/Adapters、Renderer SDK、REST、MCP、SQLite/D1、
  Worker、Queues、Rate Limits、Turnstile 的分层实现；
- Cloudflare 配置包含 Static Assets、D1、Queue producer/consumer、三个独立 Rate Limit
  binding、生产域名和结构化 Observability。

生成阶段完成后再读取 `.source/`，其产品、架构、MCP、双语发布和测试文档与此前从代码、
测试独立重建出的 15 项业务能力高度一致，证明独立基线不是由生成文档自证出来的。

## 4. 四阶段真实运行结果

| Stage | Run ID | 结果 | 关键行为 |
| --- | --- | --- | --- |
| Specification | `349b738c-b672-4f2e-b2e8-c35236dc86b0` | 完成并发布 | 3 个 Domain Specs；独立 Review 发现并修正 1 个无依据失败边界和 1 组跨 Domain XD 缺失 |
| Solution | `737ca9a4-a96a-49f8-9926-0bbd11380e0c` | 完成并发布 | 1 个 App Spec、3 个 App-Domain Specs、5 个 Implementation Units |
| Implementation | `03b96099-3ffa-4a44-86b0-6579eb445a18` | 完成并发布 | 绑定空代码基线、确认后 Code Result 哈希、9 项测试与 strict typecheck |
| Validation | `db7bcb15-92d5-4c99-9c65-ac8ce902c32f` | 核心切片发布通过 | 使用独立 oracle 的 8 项测试、26 个断言；Artifact 明示排除范围和限制 |

四个阶段都生成了正式 Artifact 与 Trace。由于当前 Artifact ID 是 Stage 内局部序列，四个
Artifact 都恰好叫 `ART-20260816-001`；这也是后文记录的引用歧义问题。

## 5. Specification 评估

### 5.1 做得好的部分

- 原始 Intent 被拆成 7 个可追溯 Fragment 和 7 个 Claim，没有借用参考设计的专有结构。
- 建立 `travel-content`、`publication`、`localization` 三个业务 Domain，责任划分合理。
- 核心需求覆盖转换、双 Renderer、不可变发布、凭证删除、故障回退、机器发布和边缘约束。
- 每个 Requirement、Acceptance Criterion 和 XD 都带 Fragment/Claim provenance。
- Review 确实产生了修订，而非直接无条件通过：删除了用户未声明的删除错误区分规则，
  并补齐外部增强失败的跨 Domain 对等关系。

### 5.2 不足

- “标准机器接口”没有在 Specification 中形成可验收的标准、transport 或互操作边界，给
  Solution 将其弱化为普通 Facade 留下空间。
- “保护高成本接口”只形成概括性事实，没有规定至少一个可观察的拒绝条件、独立策略维度或
  故障语义，导致 Implementation 漏实现后仍不容易被技术验证捕获。
- 与参考实现相比，未具体描述 YAML 安全解析、扩展保留、日期默认化、Preview 本地缓存、
  异步补译状态、REST/MCP transport、Turnstile/readiness。这些大多是模拟 Intent 没有
  明确给出的细节，属于参考等价差距，不应被模型自行臆造。

评分：Intent 忠实度 `8/10`；可验收精度 `6.5/10`；参考能力覆盖 `6/10`。

## 6. Solution 评估

### 6.1 合理性

采用函数式 Domain、Application、Ports/Adapters 的六边形方向是合理的：

- TravelDocument 由 travel-content Domain 拥有，验证后冻结；
- Localization 只改变受控文本并保持结构；
- Publication 管理幂等身份、不可变快照和删除摘要；
- Renderer 不负责地理编码；Map 只消费已有坐标；
- 存储、转换、翻译、地理编码与机器入口均可通过 Port/Adapter 替换；
- 5 个 Implementation Unit 的依赖顺序清楚，可映射到 Solution record。

这与 narra-loom 的实现方向语义一致，但不是对其目录或类结构的复制。

### 6.2 主要缺口

- `CST-PUBLICATION-SECURITY-001` 明确要求独立 `GuardPort`，但没有给出 Guard contract 的
  输入、输出、拒绝语义和放置顺序；Implementation 随后完全遗漏它。
- `CTR-MACHINE-API-001` 只声明两个操作，没有指定何为“标准”接口。最终实现只是
  `MachineFacade`，不能证明 MCP lifecycle、JSON-RPC、Streamable HTTP 或工具互操作。
- 生产事务、并发重放和边缘 Adapter 被合理列为生产替换点，但没有形成必须在当前实现中验证的
  concurrency contract；内存实现对两个并发相同请求可能让后到者收到 conflict，而不是重放回执。
- 对翻译和地理编码只有业务回退设计，缺少 deadline、batch、concurrency 和取消传播的精确合同。

评分：架构方向 `8/10`；契约精度 `6.5/10`；生产可执行性 `5.5/10`。

## 7. 生成代码评估

生成项目位于 `evaluations/narra-loom-v3-2026-08-17/generated-app`，没有复用 narra-loom
源码。它实现了 7 个源码文件和 1 个实现测试文件。

### 7.1 优点

- TypeScript strict typecheck 通过；9 项测试、24 个断言通过。
- 领域验证拒绝未知核心字段、重复 ID、顺序错误、错误版本、非法坐标，并返回冻结副本。
- 转换限制输入字节数，首次结果无效时最多修复一次。
- 地理编码查询数有上限，失败保留原活动并返回 warning。
- List/Map 都保留全部活动，Map 只为已有坐标生成 marker，未知 Renderer 确定性回退。
- 本地化只翻译受控文本单元，翻译结构异常或 Provider 失败时返回明确 fallback。
- 发布请求使用语义摘要和幂等键；重放返回同一 Publication 和同一删除凭证；调用者后续
  mutation 不改变存储快照。
- 删除只保存摘要，错误凭证安全失败，摘要比较采用固定长度循环的 best-effort constant-time
  实现。
- 机器入口不会把“已确认”当作发布成功，只有真实 PublicationService 回执表示成功。

### 7.2 代码与完整性问题

- 未实现 Solution 明确要求的 `GuardPort`，因此高成本发布入口没有独立保护。
- `MachineFacade` 不是标准 MCP transport，也没有 REST 入口。
- 内存存储只是语义测试 Adapter，没有证明多请求并发、跨实例事务或持久化恢复。
- 发布流程先读幂等键再创建；并发相同请求的第二次 create 可能得到 conflict，而不是稳定 replay。
- JavaScript 层的 constant-time 循环不是生产密码学原语保证；生产实现应把摘要比较放到可信
  crypto/repository 边界。
- 地理编码只有总数上限，没有 deadline、并发窗口或单项取消策略。
- 协议只覆盖核心对象，不包含 namespaced extension、日期/时间/时区和 YAML codec。
- 测试质量适合核心样例，但缺少 property/mutation、并发、资源耗尽和 transport contract 测试。

评分：核心代码清晰度 `8/10`；模拟 Intent 完整度 `6/10`；生产就绪度 `4/10`。

## 8. 独立 Validation 结果

独立测试文件：
`evaluations/narra-loom-v3-2026-08-17/evidence/independent-acceptance.test.ts`。

执行结果：8 项测试通过、0 失败、26 个断言。覆盖：

- 非法核心结构与重复身份拒绝；
- 输入字节与单次修复限制；
- 有界地理编码及 Provider 故障守恒；
- List/Map 完整活动与 Renderer 回退；
- 翻译失败的明确源文档回退；
- 不可变发布和响应丢失后的稳定重放；
- 幂等冲突及删除凭证负向行为；
- 机器操作发现、确认门禁和真实发布回执。

这些结果能够证明生成实现的核心切片，但不能证明：

- Guard/rate-limit/Turnstile；
- YAML parser 与扩展安全；
- 日期默认化；
- Preview IndexedDB cache；
- 服务端异步 localization 状态机；
- REST 与 Streamable HTTP MCP 互操作；
- D1/Queue/Worker 生产行为。

正式 Validation Artifact 如实列出了这些限制，但 v3 Repository 仍允许它发布为“所有结果
passed”。因此应把它解释为“声明范围内通过”，不能解释为“上游全部业务依据通过”。

评分：已执行证据质量 `8/10`；完整业务门禁能力 `5/10`。

## 9. 与 narra-loom 实际功能对照

| 独立能力 | 生成结果 | 说明 |
| --- | --- | --- |
| 1. 有界文本转换 | 部分 | 支持 Markdown/plain text 和字节上限，但不是 AI/YAML v2 完整链路 |
| 2. 不可信 YAML/JSON 安全 | 部分 | 有严格对象验证；缺 YAML codec、深度/节点/重复 key 等资源与语法攻击面 |
| 3. 扩展保留与 Activity Details | 缺失 | 没有 namespaced extensions |
| 4. 最多一次修复 | 完整 | 失败后只调用一次 repair，仍非法则拒绝 |
| 5. 日期默认与可选归一化 | 缺失 | 协议没有日期/时区模型 |
| 6. 有界地理增强 | 部分 | 总查询数有界并可回退；缺 deadline/可信度/并发窗口 |
| 7. 可插拔 List/Map | 部分 | 核心行为成立；缺 Renderer SDK lifecycle、配置和加载故障隔离 |
| 8. 结构保持翻译 | 部分 | 受控文本与回退成立；缺批次、质量门禁和 revision |
| 9. Preview 本地缓存 | 缺失 | 未实现浏览器缓存 |
| 10. 匿名不可变幂等发布 | 部分 | 单进程核心语义成立；未证明生产事务与并发 |
| 11. Locale 状态与按需补译 | 部分 | source/ready/failed/missing 语义存在；缺 processing/queue/cooldown |
| 12. 安全删除 | 部分 | 摘要、统一失败和不可读成立；生产原子/密码学边界未证明 |
| 13. REST + MCP | 部分 | 两个机器操作的业务语义成立；没有 REST/Streamable HTTP transport |
| 14. Rate Limit/Turnstile/readiness | 缺失 | GuardPort 甚至未按 Solution 落地 |
| 15. 本地与 Edge Ports | 部分 | Port 与本地替代成立；没有 Worker/D1/Queue Adapter |

汇总：完整 1 项、部分 10 项、缺失 4 项。这里衡量的是参考能力等价度，不等同于模拟
Intent 自身的评分。

## 10. Intent Loom v3 问题清单

### ILV3-NL-001：Implementation 确认步骤读取自身输出

- 严重度：阻断
- 状态：已修复
- 位置：`src/stages/implementation/resources/stage.json`
- 原因：`evaluate-confirmation` 输入引用自身尚不存在的 Step output。
- 修复：改为 `$transition.output.candidate`。
- 防复发：Resolver 新增 `DATA_REFERENCE_STEP_SELF_REFERENCE`，并增加单元测试。

### ILV3-NL-002：循环 Step 的 `$transition.output` 混入启动上下文

- 严重度：中
- 状态：待设计
- 现象：首次进入可循环 Agent Step 时，`revision`/`feedback` 可能收到前一非修订步骤的输出，
  例如初始 context，而不是空值。
- 建议：增加按来源 Step/State 条件映射，或为 bootstrap 与 revision 路径拆开 Step。

### ILV3-NL-003：跨 Stage Artifact 引用不唯一

- 严重度：高
- 状态：待修复
- 现象：Specification、Solution、Implementation、Validation 都生成
  `ART-20260816-001`，Handoff 只携带裸 ID 时无法脱离字段名安全解析。
- 建议：正式 ref 使用 `specification:ART-...`、`solution:ART-...` 等 qualified reference，
  或改为全局唯一 ID；Trace fragment 同样必须带 Stage namespace。

### ILV3-NL-004：Agent 声明状态与 Stage contract 不一致

- 严重度：高
- 状态：已修复
- 现象：Agent 文档要求 `implementation_plan_ready`、`verification_ready`、
  `structure_candidate_ready`、`validation_plan_ready` 等状态，但真实 allowed states 是
  `candidate_ready`、`structure_ready` 等。
- 影响：真实 Agent 按自身说明返回时会被 Host contract 拒绝。
- 修复：Solution、Implementation、Validation 的 Agent 文档及 README 已与实际状态对齐，
  并明确只能使用宿主提供的允许状态。
- 后续：增加静态测试，从 Agent 文档的声明段提取状态并与 Stage definition 对照。

### ILV3-NL-005：Validation Basis 可被下游缩小并产生假绿

- 严重度：阻断业务放行
- 状态：待设计与实现
- 现象：Validation Candidate 可只携带上游 Basis 的子集，Repository 只检查候选内部引用，
  不检查其与 Implementation Artifact 固定 Basis 的集合一致性。
- 本次证据：Implementation/Solution 要求 GuardPort，但 Validation Candidate 排除该能力后仍发布
  了全部 passed Artifact。
- 建议：Validation Stage 必须解析完整 Published Implementation Artifact；固定
  `validation_basis_digest`；要求所有 required condition 恰好被 result 覆盖；任何排除必须形成
  Feedback，而不是通过 Artifact。

### ILV3-NL-006：Agent 输出 contract 对 Candidate 过于宽松

- 严重度：高
- 状态：待改进
- 现象：多个 Agent state schema 只校验 `candidate: object`，大量语义错误直到 Publisher 才发现。
- 建议：为每个阶段提供 Draft Candidate schema，并在每次 Agent submit 时执行结构校验；Publisher
  保留最终跨对象语义校验。

### ILV3-NL-007：缺少四阶段端到端 Workflow 回归套件

- 严重度：高
- 状态：待补充
- 现象：单 Stage 测试没有捕获确认自引用、Code Result attachment、发布准备和 Validation scope
  收缩等跨步骤问题。
- 建议：增加最小 Host simulator，覆盖每个等待点、revision loop、confirm、retry、Code Result、
  publication transaction、restart 和 feedback route。

### ILV3-NL-008：正式时间与用户时区可读性不一致

- 严重度：低
- 状态：待文档化
- 现象：Artifact ID 使用 UTC 日期，验证发生在 Asia/Shanghai 的 2026-08-17，但 ID 是
  `ART-20260816-*`。
- 建议：继续使用 UTC 但在规范中明确，或 ID 改为无日期的全局唯一值；不要依赖本地日历理解顺序。

### ILV3-NL-009：Agent Host 失败可重试，但工具契约容易误用

- 严重度：中
- 状态：已验证恢复路径
- 现象：实验 Host 曾在不允许的 state 中多提交 `findings`，contract 拒绝该响应。
- 结果：显式 retry 可恢复且没有发布半成品，说明 Run/Retry 机制有效。
- 建议：提供生成 state-specific payload 的官方 Host helper，避免通用 `{candidate, findings}` 模板。

### ILV3-NL-010：Implementation Review 未发现 Solution 忠实性缺口

- 严重度：高
- 状态：待改进
- 现象：Solution 的 `UNIT-QUALITY-001` 和安全约束包含 GuardPort，但计划、代码、技术验证和
  Review 均将工作标为完成。
- 建议：Implementation policy 应要求每个 active Solution constraint 至少映射一个 changed
  location 或明确 verification/limitation；不能只检查 Work Unit 是否有任意文件。

### ILV3-NL-011：“标准接口”歧义没有触发 Clarification

- 严重度：高
- 状态：待改进
- 现象：Specification 的“标准机器接口”被 Solution 实现为没有标准 transport 的 Facade。
- 建议：对“标准、兼容、互操作、协议”等词要求具体 authority/version/transport 或进入 Clarify；
  Solution Review 应把无法验证的“标准”视为阻塞歧义。

## 11. 参考项目问题

### NARRA-NL-001：Cloudflare 生产 Worker 使用本地 AI Adapter

- 严重度：高
- 状态：仅记录，参考项目保持只读
- 位置：`narra-loom/apps/api/src/worker.ts`
- 证据：Worker production composition 将 `aiProvider` 固定为 `"local"`；同时 Env、Wrangler、
  部署文档和产品规格都声明 MiniMax `MiniMax-M2.7` 为生产转换 Provider。
- 影响：生产转换不会调用配置的 MiniMax；`MINIMAX_API_KEY` 和 `MINIMAX_MODEL` 实际不参与
  Worker AI 装配，与产品和部署预期不一致。
- 建议：Worker 配置改为 `aiProvider: "minimax"`，显式传入 `minimaxApiKey`、
  `minimaxModel`、可选 HTTPS endpoint，并增加 production composition test，断言 Worker 选择
  MiniMax 而不是 LocalAIProvider。

## 12. 优先改进路线

### P0：在下一次业务验证前完成

1. 固定且不可缩减的 Validation Basis，并要求每项 required condition 有结果。
2. 为 Artifact/Handoff 引入 Stage-qualified 或全局唯一引用。
3. 增加四阶段真实 Workflow 端到端回归测试。
4. 增加 Solution constraint → Implementation change/evidence 的完整性门禁。

### P1：提升 Agent 产出稳定性

1. 为中间 Candidate 使用结构化 Draft schema，不再只接受任意 object。
2. 提供官方 Host adapter/helper，自动按 allowed state 生成合法 payload。
3. 支持 route-conditioned data mapping，消除 bootstrap transition 污染。
4. 对“标准/兼容/安全/高成本保护”等不可直接验收词增加 Clarification lint。

### P2：增强工程成熟度

1. Artifact ID 改为全局唯一并统一 UTC 语义。
2. 增加 property、concurrency、resource-exhaustion、restart/recovery 测试。
3. Validation Artifact 区分 `scope_passed` 与 `intent_passed`，避免 UI 或下游误读。
4. 为每次评估保留独立 oracle、运行清单、Code Result digest 和对照矩阵，沿用本报告命名方式。

## 13. 可复核证据

- 独立基线：`evaluations/narra-loom-v3-2026-08-17/baseline/independent-functional-baseline.md`
- 模拟输入：`evaluations/narra-loom-v3-2026-08-17/inputs/`
- 正式四阶段产物：`evaluations/narra-loom-v3-2026-08-17/intent/`
- 生成实现：`evaluations/narra-loom-v3-2026-08-17/generated-app/`
- 独立验收：`evaluations/narra-loom-v3-2026-08-17/evidence/independent-acceptance.test.ts`
- Run store 与事件：`evaluations/narra-loom-v3-2026-08-17/.intent-loom/cache/v1/`

本报告是独立命名的单次评估记录；后续项目验证应创建新的评估编号和报告文件，不覆盖本文件。
