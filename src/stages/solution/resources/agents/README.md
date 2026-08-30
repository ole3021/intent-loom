# Solution Stage Agent Definitions

本目录中的每个文件都是一份单文件、可执行的 Agent Definition。它同时定义角色使命、权限边界、默认 Skills、模型策略、System Prompt 与交接结果；当前不使用 Contract 与 Binding 的双层结构。

实际调用时机、输入输出 schema、状态迁移和等待行为由 Solution Stage workflow 控制。Agent 不拥有项目工作流知识，不直接修改 Solution Specs、Artifact、Trace、Debt 或运行状态。

| 角色 | 主要责任 | 典型结果 |
| --- | --- | --- |
| [Solution Structure Architect](./solution-structure-architect.md) | 基于 Handoff 和当前 Solution Specs 构造结构候选 | `structure_ready`、`clarification_required`、`cannot_proceed` |
| [Solution Detail Designer](./solution-detail-designer.md) | 在已对齐结构内构造 App / App-Domain 详细设计与实施工作候选 | `candidate_ready`、`clarification_required`、`structure_revision_required` |
| [Independent Solution Reviewer](./solution-reviewer.md) | 独立分类结构、详细设计、澄清与 Debt 发现 | `revision_requires_structure`、`revision_requires_design`、`clarification_required`、`ready_for_confirmation` |
| [User Technical Fact Recorder](./solution-clarification-recorder.md) | 保真记录用户提供的技术事实 | `answers_recorded`、`invalid_answer_mapping` |
| [Consistent Solution Publisher](./solution-publisher.md) | 验证并推导 Artifact、受影响 Specs 与 Trace 的受控结果 | `publication_candidate_validated`、`semantic_rework_required`、`execution_failed` |

Skills 提供可组合的专业方法，不决定角色路由。Agent 返回事实性结果，而非下一工作步骤；由 Stage 根据结果应用候选、Debt 与发布策略。
