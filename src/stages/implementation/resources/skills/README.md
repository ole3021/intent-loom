# Implementation Stage Skills

本目录保存 Implementation Stage 的可复用专业方法。它们可由任意宿主调用，不绑定特定代码语言、框架、命令行、Agent 框架或存储实现；Skill 只指导实施、验证、审查、Feedback 与发布验证，不实现工作流、运行状态、代码库写入或正式持久化。

## 包结构与维护

所有 Skill 必须遵守项目级 [Skill Package Standard](../../../SKILLS.md)：`SKILL.md` 是入口，详细规则按需放入 `references/`，最小示例按需放入 `examples/`，确定性辅助能力按需放入 `scripts/`。正式模板仍只位于本 Stage 的 `templates/`；禁止复制到 Skill 包。每次改动后检查资源导航；只有具备专属脚本的 Skill 才运行该脚本。

## 核心方法

| Skill | 用途 | 主要角色 |
| --- | --- | --- |
| [implementation-handoff-intake](./implementation-handoff-intake/SKILL.md) | 固定 Solution Handoff、Code Baseline 与实施范围 | Planner、Reviewer、Publisher |
| [implementation-planning](./implementation-planning/SKILL.md) | 将实施工作映射到代码位置、依赖、验证和完成边界 | Planner、Engineer |
| [code-change-execution](./code-change-execution/SKILL.md) | 在既定设计边界内形成代码、配置、迁移与测试变更候选 | Engineer |
| [technical-verification](./technical-verification/SKILL.md) | 组织适用技术验证、证据和限制 | Verifier、Reviewer |
| [implementation-review](./implementation-review/SKILL.md) | 独立审查实施忠实性、范围、质量和验证充分性 | Reviewer |
| [implementation-feedback-authoring](./implementation-feedback-authoring/SKILL.md) | 将阻塞性设计缺口组织为可闭合的 Feedback 候选 | Reviewer |
| [implementation-publication](./implementation-publication/SKILL.md) | 校验 Code Result、Artifact 和 Trace 的一致发布候选 | Publisher |

Stage 决定实际角色调用、Skills 组合、输入输出 schema、状态迁移、Confirm 与发布门禁。固定核心 Skills 不得改变 Stage 流程、Solution 设计权威、Code Result 形成边界或正式发布边界。
