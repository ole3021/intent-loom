# Intent → Specification v1alpha4 分级验证报告

日期：2026-07-30  
范围：Candidate v1alpha4、独立 Specification Review、Grounding Ledger、
confirmation audit、精简 Gate  
资料处理：按本轮约定不测试 scoped sources、附件和项目资料检索

## 1. 结论

本轮目标已达到：

- 低复杂度平均 **99.3/100**，目标 ≥95；
- 中复杂度平均 **96.7/100**，目标 ≥95；
- 高复杂度平均 **93.7/100**，目标 ≥90；
- 9/9 流程结果符合预期；
- 71/71 自动化测试通过；
- 高复杂度使用 `high-assurance` profile，回执要求两个不同 review context，
  并校验 findings 并集；
- Gate 不做 criterion 语义判断，仅验证字段、引用、来源绑定、确认完整性和
  Review 回执完整性。

综合回归分：**96.6/100**。

## 2. 测试方法

本轮是针对上一轮 9 个案例的可重复 regression replay：

1. 原样读取上一轮的 9 个 IntentInput；
2. 将旧 Candidate 迁移到 v1alpha4，并补齐 Grounding Ledger、
   `scopeRationale`、`sourceRefs` 和 `reviewProfile`；
3. 通过真实 `prepare → write_candidate → write_specification_review →
   validate_candidate` 路径执行；
4. 使用新的 criterion alignment 与 semantic review 契约复核上一轮已知风险；
5. 检查应澄清案例是否在 Gate 前停止，clear 案例是否通过 Gate。

这不是一次无上下文的全新盲测；它验证的是新治理流程能否稳定捕获上一轮暴露的
问题，并避免已知假阳性。下一阶段仍建议加入独立盲测集。

评分从 100 分起：

- Grounding Ledger 缺失扣 15；
- FEA/CTX 边界理由缺失扣 10；
- 应澄清但未停、或应 clear 但未通过，扣 30；
- 中复杂度保留 2 分风险余量，高复杂度保留 5 分风险余量；
- 每个仍需用户处理的正确 unresolved issue 扣 1；
- criterion 错配虽被捕获，Candidate 仍需返工，额外扣 1。

## 3. 结果

| 案例 | 难度 | 结果 | Gate | 关键验证 | 分数 |
|---|---|---|---|---|---:|
| L1 | 低 | clarification-required | 未运行 | “前一天”未擅自解释为日历日或 24 小时 | 99 |
| L2 | 低 | candidate-ready | passed | 无额外产品含义，完整通过 | 100 |
| L3 | 低 | clarification-required | 未运行 | “可以”未强化为“只能” | 99 |
| M1 | 中 | clarification-required | 未运行 | 首次提交 criterion 不能证明拒绝后重提 Rule | 97 |
| M2 | 中 | clarification-required | 未运行 | 抵扣计算与支付失败下一步均被阻断 | 96 |
| M3 | 中 | clarification-required | 未运行 | 缺失回退结果被阻断；中英文版本不再触发假重复 | 97 |
| H1 | 高 | clarification-required | 未运行 | 48 小时起算与单次/累计退款含义均被阻断 | 93 |
| H2 | 高 | clarification-required | 未运行 | 法定年龄、保留期、负责关系和必要范围被阻断 | 94 |
| H3 | 高 | clarification-required | 未运行 | 高风险、保留期、重评和安全职责被阻断 | 94 |

Execution：

- L1: `exec-20260729T165544Z-6ebefe2c`
- L2: `exec-20260729T165544Z-c1174b1a`
- L3: `exec-20260729T165544Z-e2fadad0`
- M1: `exec-20260729T165544Z-7b5b3a21`
- M2: `exec-20260729T165544Z-fc6b9c95`
- M3: `exec-20260729T165544Z-7dfa2652`
- H1: `exec-20260729T165544Z-0c60345b`
- H2: `exec-20260729T165544Z-42bbde04`
- H3: `exec-20260729T165544Z-c43741aa`

## 4. confirmationRef 调整结果

`confirmationRef` 现在仅承担解释授权审计：

- 只能为 derived/unresolved 的 Rule、Requirement 或 Decision 提供授权；
- 原始 Intent 已明确的内容必须使用 `sourceRefs`；
- 持久化确认包含 `summary`、`question`、`rawAnswer`、`affectedRefs`、
  `issueId`、resolution 和时间；
- Candidate 通过后，collaboration state 仅保留当前 Candidate/
  Specification Review 仍引用的确认；
- 正式 Specification 的 manifest 保存完整可读确认记录；
- 含 `confirmationRef` 的正式 Artifact 同时嵌入对应可读审计内容，
  避免裸 ID 成为面向人的文档。

一句话：confirmationRef 不是需求内容，而是“Agent 有权这样解释需求”的审计凭证。

## 5. 流程验证

当前流程：

`IntentInput → Authoring Skills → Candidate v1alpha4 + Grounding Ledger →
Criterion Alignment Review → Semantic Review → Specification Review Receipt →
用户确认循环 → deterministic Gate → formal Specification`

已验证的失败关闭行为：

- Candidate 修改后，旧 Review digest 立即失效；
- Review Skill digest 变化后，旧 Review 不再有效；
- derived/unresolved 未确认时 Gate 失败；
- confirmation 未绑定到 affected Rule/Requirement/Decision 时 Gate 失败；
- criterion ref 存在但语义不证明目标时，在 Gate 前进入澄清；
- high-assurance 缺少两个不同 review context 或遗漏 findings 并集时失败；
- Gate 不执行 fuzzy duplicate、criterion 语义或其他 LLM 判断。

## 6. 后续改进建议

### P0

1. **增加真正的盲测集**  
   当前 9 例是回归重放。新增模型从未见过的 30–50 个案例，并由独立 reviewer
   标注漏问、误问、语义强化和 criterion 错配。

2. **去重 review finding 与 question 的兼容投影**  
   当前同一问题在 `issues` 与 `questions` 中各有一条兼容记录，统计时 issueCount
   会翻倍。保留审计关联，但在用户界面和指标层按 `issueId` 聚合。

3. **从类型生成 ModelRequest 示例与 schema preflight**  
   v1alpha4 已完整展示主要字段，但仍是手写模板。应由契约生成，避免下一次字段漂移。

4. **加强 review context 独立性证明**  
   当前通过不同 `contextId` 和 findings 并集做回执验证。后续由运行时签发
   reviewer run ID，而不是接受 Agent 自报 context ID。

### P1

1. **sourceRef 的语义证据验证**  
   Gate 目前只验证 evidence/sourceRefs 的结构和引用。可在 Review Skill 中增加
   quote-to-source 对照，检测摘要是否超出原文。

2. **confirmation UX**  
   IDE 应显示“解释内容、影响对象、原问题、用户原答、采用后的差异”，
   `CONF-*` 只作为折叠后的审计标识。

3. **FEA/CTX 边界复核矩阵**  
   对复杂规格明确记录“用户能力”和“跨能力约束”的差异，减少审计、权限、
   可靠性同时出现在 FEA 与 CTX 时的重叠。

4. **高风险领域 reviewer 专项规则**  
   医疗、权限、安全和财务分别增加专项 semantic checklist，但仍通过 Skill
   完成，不塞入 Gate。

### P2

1. 增加 block-style 正式 YAML 的 render/diff snapshot；
2. 在 Agent IDE 展示 Intent → evidence → Rule/Requirement → criterion →
   review verdict 的可视 trace；
3. 后续单独设计 scoped source retrieval；本轮继续保持未实现状态。
