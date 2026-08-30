# Specification Stage Templates

本目录保存 Specification Stage 的设计模板。模板定义工作结构与正式产物的字段形态；生成后的项目文件写入 `intent/specification/`，不写回本目录。

模板中的所有 Stage、Container、Kind、缩写与标识符结构以根目录的 [Naming and Abbreviation Registry](../../../NAMING.md) 为准；本目录不定义独立命名规则。

| 模板 | 用途 | 正式目标路径 |
| --- | --- | --- |
| [specification-artifact.yaml](./specification-artifact.yaml) | Publish 后不可变 Artifact 的结构；未发布 Candidate 使用同一业务内容字段 | `intent/specification/artifacts/{{artifact_id}}.yaml` |
| [domain-spec.md](./domain-spec.md) | 由当前 Sources 生成、供下游使用的完整人类可读 Domain 视图 | `intent/specification/domains/{{domain_slug}}.md` |
| [trace.json](./trace.json) | Source、Artifact、文件路径与 XD 关系卡片之间的派生导航索引 | `intent/specification/trace.json` |

## 使用约束

- Publish 的原子发布集合是本次 Artifact、受影响 Domain Specs 与 Trace；正式读取与发布均经 Specification Repository。通用锁、暂存和故障恢复规则见 [Publication Transaction](../../../kernel/publication.md)。
- `specification-artifact.yaml` 只定义 Published Artifact；未发布 Candidate 不写入 Artifact 正式目标路径。
- Published Artifact 的 `artifact.status` 固定为 `published`；执行中的工作材料不属于 Artifact。
- 不保存额外澄清状态字段。澄清需求与解决情况由 `clarifications` 是否为空及每条 `answer` 是否为用户提供的非空值推导；Answer 不得由 Agent 提供，有未回答条目时不得 Confirm 或 Publish。
- 一个 Clarification 使用 Artifact-local `CLR-<SEQUENCE>` 标识完整的 Question / Answer 单元；跨 Artifact 引用使用 `ArtifactRef#CLR-<SEQUENCE>`。
- Candidate 中用户可纠正已记录 Answer；直接更新同一 Clarification，不保存历史、supersession 或新 ID，并使 confirmation 失效、按正常业务路由进入 `analysis`。
- 每个 Artifact 恰有一个 `intent` 对象，因此它没有本地 ID；Fragment 仍使用 Artifact-local ID。
- 模板中的 `{{...}}` 表示生成时必须替换的占位符；可选字段使用 `null` 或空数组表示尚无内容。
- `source_type` 只允许 `business_object`、`requirement`、`acceptance_criterion`、`cross_domain_relation`。
- Claim 的直接来源引用字段统一为 `provenance`，指向建立它的 Intent Fragment 或 Clarification Answer。
- Business Object 与 Requirement 通过 `provenance` 引用 Fragment 或 Clarification。
- AC 与 XD 不写直接 provenance，只通过稳定 Requirement ID 表达派生关系。
- 每个参与 Domain 使用一个本地 XD，并通过 `related_xd_ids` 链接其他 Domain 的 active XD；完整跨域需求由这些本地声明共同表达。
- 当前 Domain Spec 中对 Requirement 的引用不包含 `@revision`，消费时解析到最新 active revision。
- Claims 直接位于 Artifact 顶层；Domain 变化记录在 `domain_mutations.source_changes` 中。
- Claim 的最终处理只由 `disposition`、`related_current_sources` 与关联 Source changes 完整表达，不另存重复的判定说明字段。
- Published Artifact 的 `resulting` 快照是 Domain Spec 生成、正式产物验证和 Source 变更演进的结构化依据。
- `change_summary` 是可选的 Agent 生成人类可读交接摘要，不是权威业务语义，不参与 `confirmation.content_digest` 或发布校验。
- 每个 revise / retire 必须保存完整自包含的 `previous` 与 `resulting`；发布前 `previous` 必须精确匹配变更前当前已发布 Source revision，不能替换为 base-revision-only 引用。
- Domain Spec 的领域责任、领域契约、范围内与非目标是分析生成的解释性材料，不单独追踪 provenance、revision 或 mutation，且不得引入当前 Sources 不支持的业务事实。
- `confirmation.content_digest` 是实现无关且可验证的完整候选内容摘要；模板不规定算法、字段排序或序列化方式。
- `confirmation` 锁定完整 Candidate 及其 Source-change 组合；任何语义变化都必须清除它并按正常业务路由进入 `analysis`。
- Trace 是面向大量 Specs、Artifacts 与 Sources 的持久化派生索引；它从当前 XD Sources 派生非权威关系卡片。卡片以排序后的成员 XD IDs 为自然身份，不另设稳定 group ID；展示参与 Domain IDs、全体成员一致的单一 `relation_type`、按 XD ID 分别保存的 `business_objective` 原文和派生状态。仅当所有成员 active 时卡片才为 active，所有字段都必须能从当前 XD Sources 重建；不增加二级索引。

完整语义、状态转换、质量门禁与 mutation 约束以 [Specification Stage](../specification.md) 为准。
