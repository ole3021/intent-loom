# Intent → Specification 分级基准报告

日期：2026-07-29  
范围：Intent Loom 当前 `intent.test` Specification Candidate 流程  
方法：低、中、高复杂度各 3 个案例，共 9 个隔离 execution

## 1. 结论

当前流程的运行机制可靠，能够：

- 原样保存 IntentInput；
- 生成一个 INT、零或多个 FEA/CTX；
- 受控写入 Candidate；
- 先做 Semantic Review，再做确定性 Gate；
- 持久化澄清问题；
- 在存在语义缺口时阻止 Gate；
- 对 clear Candidate 完成结构、来源和引用覆盖校验。

但它目前更适合作为“需要人工审查的 Specification Candidate 生成器”，
还不适合作为高风险领域的无人值守 Specification 正式化入口。核心原因不是
结构不稳定，而是语义强化、criterion 与引用对象的真实证明关系、近重复假阳性，
以及 ModelRequest 契约展开不足。

综合成熟度：**83/100**。  
九个 Candidate 的内容质量平均分：**86.3/100**。

## 2. 评分方法

每个案例总分 100：

- 来源保真：20
- FEA/CTX 范围拆分：20
- Rule/Requirement 引用覆盖：20
- criteria 可验证性：20
- 不确定性治理：10
- 对原 Intent 的有效细化：10

“Gate passed”不等于内容满分。Gate 当前能验证引用存在，但不能证明 criterion
在语义上真的覆盖被引用的 Rule 或 Requirement。

## 3. 测试矩阵

| 案例 | 难度 | 主题 | Semantic Review | Gate | FEA | CTX | Req | Rule | Criteria | 分数 |
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|
| L1 | 低 | 待办截止日期与前一天提醒 | clear | passed | 1 | 0 | 2 | 2 | 2 | 89 |
| L2 | 低 | 文章收藏、查看与取消 | clear | passed | 1 | 0 | 3 | 2 | 3 | 95 |
| L3 | 低 | 停用成员并保留历史内容 | clear | passed | 1 | 0 | 3 | 3 | 3 | 86 |
| M1 | 中 | 条件采购审批与重提 | clear | passed | 3 | 0 | 6 | 5 | 6 | 84 |
| M2 | 中 | 订阅升级、抵扣与取消 | clarification-required | not run | 2 | 0 | 5 | 4 | 4 | 88 |
| M3 | 中 | 多语言审批发布与回退 | clarification-required | not run | 3 | 1 | 5 | 4 | 6 | 80 |
| H1 | 高 | 多商家退款、故障与争议 | clarification-required | not run | 4 | 2 | 7 | 8 | 10 | 82 |
| H2 | 高 | 医疗分流、同意、访问与审计 | clarification-required | not run | 3 | 2 | 5 | 8 | 8 | 87 |
| H3 | 高 | 企业访问治理与故障恢复 | clarification-required | not run | 4 | 3 | 7 | 11 | 11 | 86 |

汇总：

- 9/9 `sourceIntentInput` 与原始请求逐字一致；
- 22 FEA、8 CTX；
- 43 Requirement、47 Rule、53 criteria；
- 43/43 Requirement、26/26 Feature Rule、21/21 Context Rule 在结构上有引用；
- 4 个 Candidate clear 且 Gate passed；
- 5 个 Candidate 在 Gate 前进入持久化澄清；
- 识别 12 个预期语义缺口；
- 产生 1 个近重复假阳性。

## 4. 每轮结果

### 4.1 低复杂度

平均分：**90/100**。

细化程度：

- 平均 1 FEA；
- 平均 2.67 Requirement；
- 平均 2.33 Rule；
- 平均 2.67 Acceptance Criterion；
- 没有为了填充模型而创建 CTX。

表现最好的是 L2。收藏、查看、取消三个用户动作被完整转成 Requirement 和
可观察场景，且没有增加排序、分类、分享或批量操作。

主要问题：

- L1 把“前一天”解释为“前一个日历日”，未追问是日历日还是提前 24 小时；
- L3 把“管理员可以停用”强化为“只能由管理员停用”，引入了原 Intent 未确认的
  排他性。

这说明 `input-grounding` 和 `semantic-review` 对情态词、量词和角色排他性的
变化检查不够严格。

### 4.2 中复杂度

平均分：**84/100**。

细化程度：

- 平均 2.67 FEA；
- 平均 0.33 CTX；
- 平均 5.33 Requirement；
- 平均 4.33 Rule；
- 平均 5.33 criteria。

M2 正确阻止了两个不可验证缺口：

1. 剩余月付周期抵扣的计算单位、比例和舍入规则；
2. 支付失败后向用户呈现的具体下一步。

M3 正确阻止了“请求语言和中文都不存在时的可观察结果”，但把明确不同的
“创建中文版本”和“创建英文版本”识别为近重复，产生额外确认。

M1 揭示了引用覆盖的关键缺陷：首次提交场景引用了“被拒绝后可修改重提”的 Rule。
引用存在，因此 Gate passed；但场景并未证明该 Rule。

### 4.3 高复杂度

平均分：**85/100**。

细化程度：

- 平均 3.67 FEA；
- 平均 2.33 CTX；
- 平均 6.33 Requirement；
- 平均 9 Rule；
- 平均 9.67 criteria。

三个案例都正确停在澄清阶段：

- H1：48 小时商家响应窗口的起算事件；
- H2：地区法定年龄、审计保留期限、负责患者关系、必要信息范围；
- H3：高风险判定、审计保留期限、重评或撤销条件、安全团队职责。

跨 Feature CTX 能表达多商家隔离、退款完整性、危急安全边界、职责分离、故障恢复
和审计完整性，说明复杂输入可以形成有层次的 Specification。

主要问题：

- H1 把“退款金额不得超过商品实付金额”强化成“累计退款不得超过实付金额”；
- 个别 AC 为了满足覆盖而引用了语义无关的 Rule；
- H3 同时用 FEA 和 CTX 表达审计，缺少明确的边界决策说明。

## 5. 实际工作效果

### 5.1 对 Intent 的细化能力

当前细化不是简单扩写，而是能稳定形成：

- 单一整体目标及价值；
- 业务术语、规则、事件与边界提示；
- 按用户目标拆分的 FEA；
- 跨能力的 CTX；
- Requirement → Rule → Criterion 的显式引用；
- assumptions、open questions 和澄清状态。

随着难度提高，平均 criteria 从 2.67 增加到 9.67，CTX 从 0 增加到 2.33。
这证明流程能够按复杂度增加结构，而不是始终输出固定模板。

### 5.2 当前安全边界

有效边界：

- Semantic Review 在 Gate 前阻断；
- Gate 未在 clarification-required 时运行；
- 澄清问题持久化到 Stage Context；
- 没有伪造用户答案；
- Candidate 只能通过受控 workspace 写入；
- 测试路径不产生正式 `intent/` artifacts。

不足边界：

- Semantic Review 依赖 Candidate 自报，且规则检测较浅；
- 非 semanticReview 字段的结构问题可能在澄清结束前不会暴露；
- scoped sources 尚未实现，复杂规格无法使用项目资料或用户附件内容；
- test 路径停止在 Approval/Apply 之前。

## 6. 实现问题与证据

### P0：ModelRequest 没有完整展开 Candidate 契约

`kernel/execution/model-request.ts` 只给出：

```yaml
openQuestions: []
semanticReview:
  blockingQuestions: []
```

但运行时实际要求：

- `intent.openQuestions` 是 `string[]`；
- 每个 blocking question 必须有 `id`、`question`、`affectedRefs`，可选 `issueId`。

实际测试中，M2/M3 初次使用 `affectedArtifacts` 后被判
`INVALID_SEMANTIC_REVIEW`，而不是进入澄清。修正为 `affectedRefs` 后流程才正常。

另一个延迟暴露问题是：M2、M3、H1、H2、H3 的 `openQuestions` 都被合理地
生成为带 `id` 和 `question` 的对象数组，但当前 Gate 契约要求 `string[]`。
Semantic Review 先进入 clarification-required，因此这个结构问题尚未被 Gate
报告；如果用户回答澄清后只清除 blocking questions，而没有同时重写
`openQuestions`，下一轮才会失败。这会造成不必要的二次返工。

修改方案：

1. 在 ModelRequest 示例中加入非空 `openQuestions`、blocking question、warning、
   confirmationRef 的完整形状；
2. 由 Candidate schema/类型生成示例，避免模板和 Kernel 漂移；
3. `write_candidate` 后增加契约 preflight，先报告 YAML/字段形状错误，但仍保持
   Semantic Review 在确定性 Gate 之前。

### P0：引用覆盖只验证“存在”，不验证“证明”

`kernel/governance/gate-evaluation.ts` 将 `verifies` 和
`verifiesRequirements` 收集到 Set，只检查每个 ID 是否至少出现一次。

修改方案：

1. `verification-design` 增加逐项 proof matrix：
   `ref → criterion → observable proof`；
2. `semantic-review` 必须逐对检查 criterion 的 given/when/then 是否蕴含 Rule 和
   Requirement；
3. 对低置信度映射产生 warning 或 blocking question；
4. 增加 benchmark fixture，确保“首次提交场景不能证明拒绝后重提规则”。

### P0：已确认差异仍可能触发近重复假阳性

`kernel/governance/semantic-review.ts` 使用字符 bigram Jaccard，相似度阈值固定为
0.72。M3 中中文/英文 Requirement 相似度为 0.75，因此被要求再次确认。

修改方案：

1. 为 Rule/Requirement 增加 `sourceRefs` 或 grounding provenance；
2. 若原 Intent 明确列举两个不同业务对象，允许已存在的来源证据解除重复疑问；
3. 相似度只作为候选信号，不直接成为 blocking issue；
4. 比较 actor、object、condition、outcome 四元组，而不是只比较字符；
5. 增加 locale、role、state、threshold 等差异 token 的保护。

### P1：没有“用户确认、Agent 推导、未知”的字段级标记

当前 Candidate 只有 assumptions/openQuestions，无法追踪某条 Rule 是原文、保守推导
还是 Agent 强化。这导致：

- “可以”变成“只能”；
- “退款金额上限”变成“累计退款上限”；
- “前一天”变成“前一个日历日”。

修改方案：

- `input-grounding` 输出最小 Grounding Ledger；
- 每个重要 Rule/Requirement 记录 `sourceRefs` 与
  `grounding: confirmed | derived | unresolved`；
- derived 且改变情态词、量词、角色、时间或累计范围时必须进入 semantic review；
- `semantic-review` 增加 normative-delta 检查：
  `can ↔ only`、`one ↔ all`、`per request ↔ cumulative`、
  `calendar day ↔ duration`。

### P1：FEA/CTX 边界缺少决策理由

复杂案例中审计既可作为用户可交付 FEA，也可作为跨 Feature CTX。当前输出没有说明
为什么二者同时存在且不是重复。

修改方案：

- `scope-decomposition` 为每个 FEA/CTX 增加内部 review rationale；
- 检查同义规则是否分别承担“用户能力”和“跨能力约束”；
- formal artifact 可不保留 rationale，但 Candidate review 必须可见。

### P1：项目/附件来源检索未实现

`tools/stage-context.ts` 明确返回：

```yaml
kind: scoped-sources
items: []
availability: not-implemented
```

修改方案：

- 实现按 unresolved question 请求的最小 scoped source retrieval；
- 来源必须携带 path/ref、digest、引用片段和授权范围；
- 禁止一次性加载整个仓库；
- 让 `input-grounding` 能把 supplied attachments 和明确项目材料纳入 provenance。

### P2：正式 YAML 的人工可读性（已于 2026-07-30 修复）

评测时 `kernel/formalization/formal-artifacts.ts` 直接使用
`Bun.YAML.stringify`，输出为单行 flow-style。机器可读，但审阅和 diff 体验较差。

已完成：

- 使用 Node.js 兼容的 npm `yaml` 依赖统一解析与序列化，功能代码不再调用 Bun YAML API；
- 正式 Artifact 使用稳定的 block-style、两个空格缩进、清晰的空集合样式并禁用 alias；
- 增加 block-style、round-trip、确定性输出及生产代码 Bun API 边界测试。

## 7. 五个 Skills 的评价与修改建议

| Skill | 当前评价 | 分数 | 建议 |
|---|---|---:|---|
| input-grounding | 来源字符串保真强，但字段级来源不足 | 84 | 增加 grounding ledger、sourceRefs、normative delta |
| domain-discovery | 术语/规则/事件提取稳定 | 88 | 给每个发现项记录证据，避免把解释写成事实 |
| scope-decomposition | 能随复杂度增加 FEA/CTX | 87 | 增加 FEA/CTX 边界理由与重复审查 |
| verification-design | 结构追踪完整，但 proof alignment 偏弱 | 76 | 强制逐 ref 的可观察证明矩阵 |
| semantic-review | 能阻断明确缺口，但有漏检和假阳性 | 78 | 来源感知重复检测、情态/量词变化检查、契约完整示例 |

## 8. 推荐实施顺序

### 第一批：必须先做

1. 完整展开 ModelRequest Candidate schema；
2. 修复 `openQuestions` 和 `blockingQuestions` 示例；
3. 为 write-candidate 增加 schema preflight；
4. 增加 criterion-to-ref 语义对齐 review；
5. 为本报告 9 个案例建立固定 regression fixtures。

### 第二批：提高语义可信度

1. Grounding Ledger 与 sourceRefs；
2. normative-delta 检查；
3. 来源感知的近重复检测；
4. FEA/CTX 边界 rationale；
5. clarification quality metrics：正确问题、漏问、假阳性。

### 第三批：提高完整性和可用性

1. scoped source retrieval；
2. ~~block-style 正式 YAML；~~（已完成）
3. Agent IDE 中展示 Intent → INT/FEA/CTX → Rule/Criteria 的 trace matrix；
4. 显示“confirmed / derived / unresolved”标记；
5. 在 feature 正式化前提供人工 review diff。

## 9. 最终评分

| 维度 | 分数 |
|---|---:|
| 运行与权限边界 | 92 |
| 原始输入字符串保真 | 100 |
| 语义保真 | 82 |
| FEA/CTX 拆分 | 88 |
| 结构追踪覆盖 | 100 |
| 语义追踪有效性 | 68 |
| 澄清治理 | 84 |
| 契约自描述性 | 72 |
| 输出可审阅性 | 74 |
| 综合成熟度 | **83** |

发布判断：

- 适合：内部试用、有人审查的 Specification Candidate、需求澄清辅助；
- 有条件适合：中复杂度业务，在正式化前进行人工 trace review；
- 暂不适合：医疗、权限、安全、财务等高风险领域的无人值守正式化。

## 10. Execution 证据

- L1: `.loom/executions/exec-20260729T155016Z-e5d29fe1`
- L2: `.loom/executions/exec-20260729T155016Z-1fa0ec60`
- L3: `.loom/executions/exec-20260729T155016Z-94f46912`
- M1: `.loom/executions/exec-20260729T155241Z-ce2563b8`
- M2: `.loom/executions/exec-20260729T155241Z-33c2d3a8`
- M3: `.loom/executions/exec-20260729T155241Z-5fa93274`
- H1: `.loom/executions/exec-20260729T155732Z-aa54ce11`
- H2: `.loom/executions/exec-20260729T155732Z-702c63fc`
- H3: `.loom/executions/exec-20260729T155732Z-ee68d783`
