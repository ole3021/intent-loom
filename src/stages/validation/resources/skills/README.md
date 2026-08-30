# Validation Skills

本目录保存 Validation Stage 可组合调用的专业能力包。Agent 在其定义中声明默认 Skills；Workflow 决定调用时机、输入输出契约、路由与发布，Kernel 负责通用运行机制。Skill 不得改变这些边界，也不得修改上游事实、代码或正式对象。

| Skill | 作用 | 默认使用者 |
| --- | --- | --- |
| `validation-handoff-intake` | 固定并检查验证所消费的 Implementation Handoff、Code Result 与 Validation Basis | Planner、Reviewer、Publisher |
| `validation-planning` | 将明确验证依据编排为范围受控的计划、环境与证据要求 | Planner、Executor |
| `acceptance-execution` | 对固定 Code Result 执行并记录业务验收观察 | Executor |
| `validation-evidence-review` | 独立审查依据、环境、证据与结论 | Reviewer |
| `validation-feedback-authoring` | 形成并检查回传 Implementation 或 Solution 的反馈 | Reviewer |
| `validation-publication` | 检查 Confirm 后通过结果的 Artifact 与 Trace 发布门禁 | Publisher |

每个 Skill 都以 `SKILL.md` 为入口。`references/`、`examples/` 与 `scripts/` 仅在存在实际用途时创建；模板仍以 [Validation Templates](../templates/README.md) 为唯一权威，不在 Skill 中复制。

完整 Skill 包约束见项目级 [SKILLS.md](../../../SKILLS.md)。
