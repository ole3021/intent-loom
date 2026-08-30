# Specification Stage Skills

本目录保存 Specification Stage 的可复用语义方法。它们可由任意宿主调用，不绑定特定协议、命令行、Agent 框架或存储实现；skill 只指导专业方法、分析、审查与候选构造，不实现工作流、不持久化状态，也不裁决权威事实。

## 包结构与维护

所有 Skill 必须遵守项目级 [Skill Package Standard](../../../SKILLS.md)：`SKILL.md` 是入口，详细规则按需放入 `references/`，最小示例按需放入 `examples/`，确定性辅助能力按需放入 `scripts/`。正式模板仍只位于本 Stage 的 `templates/`；禁止复制到 Skill 包。每次改动后检查资源导航；只有具备专属脚本的 Skill 才运行该脚本。

## 核心方法

核心 skill 完成一类完整的 Specification 工作；由 Stage 绑定到合适的角色，并按输入特征组合专项能力。

| Skill | 用途 | 主要角色 |
| --- | --- | --- |
| [specification-artifact-authoring](./specification-artifact-authoring/SKILL.md) | 将 grounded 输入组织为完整、可审查的候选 | Author |
| [specification-review](./specification-review/SKILL.md) | 独立审查候选的业务完整性、可独立理解性与可验证性 | Reviewer |
| [specification-publication](./specification-publication/SKILL.md) | 推导正式结果候选并验证一致性 | Publisher |

## 专项能力

专项 skill 按任务需要叠加到核心方法；它们不拥有角色、状态或路由权力。

| Skill | 用途 | 常见使用者 |
| --- | --- | --- |
| [intent-intake-guidance](./intent-intake-guidance/SKILL.md) | Ground 输入，分离用户事实、确认事实与模型解释 | Author、Reviewer、Clarification Recorder |
| [domain-lifecycle-discovery](./domain-lifecycle-discovery/SKILL.md) | 发现共享语言、对象、生命周期与最小 Domain / Requirement 边界 | Author、Reviewer |
| [outcome-criteria-design](./outcome-criteria-design/SKILL.md) | 设计或审查可观察、可判断且有来源的验收事实与 AC | Author、Reviewer |
| [claim-provenance-alignment-review](./claim-provenance-alignment-review/SKILL.md) | 检查 Claim 与 Fragment / Answer 的直接语义支撑 | Author、Reviewer、Publisher |
| [cross-domain-xd-analysis](./cross-domain-xd-analysis/SKILL.md) | 构造或验证本地 XD 与可重建 Trace 关系卡片 | Author、Reviewer、Publisher |

所有方法以 [Specification Stage](../specification.md)、[Templates](../templates/README.md) 和根目录 [Naming and Abbreviation Registry](../../../NAMING.md) 为准。Stage 决定实际角色调用、skills 组合、输入/输出 schema、状态迁移、确认与发布门禁；角色定义见 [Agent Definitions](../agents/README.md)。
