# Implementation Stage Agent Definitions

本目录中的每个文件都是一份单文件、可执行的 Agent Definition。它定义角色使命、权限边界、默认 Skills、模型策略、System Prompt 与交接结果；当前不使用 Contract 与 Binding 的双层结构。

实际调用时机、输入输出 schema、状态迁移、等待、Confirm 和 Publish 由 Implementation Stage workflow 控制。Agent 不直接修改代码库、Artifact、Trace、Feedback 或运行状态；代码写入与正式持久化只能由宿主在对应 Stage 门禁后执行。

| 角色 | 主要责任 | 典型结果 |
| --- | --- | --- |
| [Implementation Planner](./implementation-planner.md) | 固定 Handoff 与 Code Baseline，形成实施和验证计划 | `candidate_ready`、`clarification_required`、`solution_revision_required` |
| [Implementation Engineer](./implementation-engineer.md) | 在既定设计边界内提出代码、配置、迁移和测试变更候选 | `candidate_ready`、`clarification_required`、`solution_revision_required` |
| [Technical Verifier](./technical-verifier.md) | 组织技术验证、证据和限制 | `candidate_ready`、`revision_requires_implementation`、`solution_revision_required` |
| [Independent Implementation Reviewer](./implementation-reviewer.md) | 独立审查忠实性、范围、质量和验证，分类处理结果 | `revision_requires_implementation`、`solution_revision_required`、`ready_for_confirmation` |
| [User Implementation Fact Recorder](./implementation-clarification-recorder.md) | 保真记录用户补充的工程环境事实 | `answers_recorded`、`invalid_answer_mapping` |
| [Implementation Publisher](./implementation-publisher.md) | 校验 Code Result、Artifact 与 Trace 的一致发布候选 | `publication_candidate_validated`、`semantic_rework_required`、`execution_failed` |

Skills 提供可组合的专业方法，不决定角色路由。Agent 返回事实性结果，而非下一工作步骤；Stage 根据结果决定 Candidate 更新、Feedback、Confirm 与发布策略。
