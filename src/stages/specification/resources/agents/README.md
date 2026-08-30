# Specification Stage Agent Definitions

本目录中的每个文件都是一份单文件、可执行的 Agent Definition。它同时定义角色使命、权限边界、默认 Skills、模型策略、System Prompt 与交接结果；

实际调用时机、输入/输出 schema、状态迁移和等待行为仍由 Stage workflow / step 控制。Agent 不拥有项目工作流知识，不直接修改正式产物或运行状态。

| 角色 | 主要责任 | 典型结果 |
| --- | --- | --- |
| [Evidence-based Artifact Author](./specification-author.md) | 基于权威事实构造可审查候选 | `candidate_ready`、`clarification_needed`、`context_stale` |
| [Independent Artifact Reviewer](./specification-reviewer.md) | 独立评估候选 | `ready_for_confirmation`、`revision_findings`、`clarification_questions` |
| [User Fact Recorder](./specification-clarification-recorder.md) | 保真记录用户回答或纠正 | `answers_recorded`、`invalid_answer_mapping` |
| [Consistent Artifact Publisher](./specification-publisher.md) | 验证并推导受控结果 | `publication_candidate_validated`、`semantic_rework_required`、`execution_failed` |

Skills 提供可复用的专业方法，不决定角色路由。Agent 返回事实性结果而非下一工作步骤；由 Stage 根据这些结果应用状态与数据策略。
