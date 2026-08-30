# Validation Stage Agent Definitions

本目录中的每个文件都是一份单文件、可执行的 Agent Definition。它定义角色使命、权限边界、默认 Skills、模型策略、System Prompt 与交接结果；当前不使用 Contract 与 Binding 的双层结构。

实际调用时机、输入输出 schema、状态迁移、等待、Confirm 和 Publish 由 Validation Stage workflow 控制。Agent 不直接修改代码、Implementation、Solution、Artifact、Trace、Feedback 或运行状态；正式持久化只能由宿主在对应 Stage 门禁后执行。

| 角色 | 主要责任 | 典型结果 |
| --- | --- | --- |
| [Validation Planner](./validation-planner.md) | 固定 Implementation Handoff、Validation Basis、Code Result 与环境，形成最小验收计划 | `candidate_ready`、`clarification_required`、`implementation_revision_required`、`solution_revision_required` |
| [Validation Executor](./validation-executor.md) | 执行业务验收、跨 App、Contract、迁移与运行前条件验证，形成观察证据候选 | `candidate_ready`、`clarification_required`、`implementation_revision_required`、`solution_revision_required` |
| [Independent Validation Reviewer](./validation-reviewer.md) | 独立审查依据、环境、证据和结论，分流验证补充、澄清或上游 Feedback | `revision_requires_validation`、`implementation_revision_required`、`ready_for_confirmation` |
| [User Validation Fact Recorder](./validation-clarification-recorder.md) | 保真记录用户补充的环境、访问、数据准备与验收执行事实 | `answers_recorded`、`invalid_answer_mapping` |
| [Validation Publisher](./validation-publisher.md) | 校验通过结果、Code Result、Artifact 与 Trace 的一致发布候选 | `publication_candidate_validated`、`semantic_rework_required`、`execution_failed` |

Skills 提供可组合的专业方法，不决定角色路由。Agent 返回事实性结果，而非下一工作步骤；Stage 根据结果决定 Candidate 更新、Feedback、Confirm 与发布策略。
