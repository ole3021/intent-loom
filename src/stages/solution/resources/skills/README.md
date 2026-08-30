# Solution Stage Skills

本目录保存 Solution Stage 的可复用专业方法。它们可由任意宿主调用，不绑定特定协议、命令行、Agent 框架或存储实现；Skill 只指导结构、详细设计、审查与发布验证，不实现工作流、运行状态或正式持久化。

## 包结构与维护

所有 Skill 必须遵守项目级 [Skill Package Standard](../../../SKILLS.md)：`SKILL.md` 是入口，详细规则按需放入 `references/`，最小示例按需放入 `examples/`，确定性辅助能力按需放入 `scripts/`。正式模板仍只位于本 Stage 的 `templates/`；禁止复制到 Skill 包。每次改动后检查资源导航；只有具备专属脚本的 Skill 才运行该脚本。

## 核心方法

| Skill | 用途 | 主要角色 |
| --- | --- | --- |
| [solution-handoff-intake](./solution-handoff-intake/SKILL.md) | 固定上游 Handoff 范围、当前设计基线与本次影响范围 | Structure Architect、Reviewer、Publisher |
| [app-domain-structure-design](./app-domain-structure-design/SKILL.md) | 设计 App 边界、owner、App-Domain Role 与结构覆盖 | Structure Architect、Reviewer |
| [cross-app-contract-design](./cross-app-contract-design/SKILL.md) | 设计与审查跨 App Contract 语义核心和技术 realization | Structure Architect、Detail Designer、Reviewer |
| [app-domain-detail-design](./app-domain-detail-design/SKILL.md) | 在已对齐结构内设计组件、依赖、数据责任、约束与 Decision | Detail Designer、Reviewer |
| [implementation-work-design](./implementation-work-design/SKILL.md) | 形成可独立交给 Implementation 的工作单元与技术验证边界 | Detail Designer、Reviewer、Publisher |
| [solution-coverage-impact-review](./solution-coverage-impact-review/SKILL.md) | 检查 Specification 覆盖、当前设计影响和未受影响范围 | Reviewer、Publisher |
| [solution-design-review](./solution-design-review/SKILL.md) | 独立分类结构、详细设计、澄清与 Design Debt 发现 | Reviewer |
| [solution-publication](./solution-publication/SKILL.md) | 推导并验证 Artifact、受影响 Specs 与 Trace 的一致结果 | Publisher |

Stage 决定实际角色调用、Skills 组合、输入输出 schema、状态迁移、Align、Confirm 与发布门禁。固定核心 Skills 不得改变 Stage 流程或权威边界。

未来可在指定步骤挂载用户扩展 Skill：它们可以补充架构偏好、框架落地、目录、测试、安全、性能或团队规范；不得替换固定 Agent、改写 Handoff、改变 owner / Contract 语义、跳过 Review / Align / Confirm，或直接持久化正式结果。
