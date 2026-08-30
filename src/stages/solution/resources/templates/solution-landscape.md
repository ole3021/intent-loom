# Solution Landscape：{{system_name}}

> 本文档是当前系统的全局 Solution 地图。它聚合并导航 App Solution Specs 与 App-Domain Solution Specs，用于查看系统边界、唯一 owner、跨 App 协作和系统级约束。
>
> Landscape 不复制或修改 App、App-Domain、Component、Contract 或业务 Domain 的原始设计事实。App-Domain Role 的原始记录位于各 App-Domain Solution Spec；本文件只聚合、校验与导航。

- 系统：`{{system_name}}`
- 当前状态：`active | retired`
- 当前 revision：`{{revision}}`
- 形成当前 revision 的 Solution Artifact：`{{artifact_ref}}`

## 1. 系统身份与范围（System Identity）

- 系统目的：{{系统要实现的整体价值}}
- 系统边界：{{系统包含的能力与外部边界}}
- 非范围：{{明确不属于当前系统的内容}}
- 全局运行边界：{{部署、网络、组织或其他系统级边界}}

## 2. App 地图（App Map）

> 每行只提供 App 级导航与概览；App 的完整设计以引用的 App Solution Spec 为准。

| App Solution Spec | App 类型 | App 目的 | 主要入口 | 运行 / 交付边界 |
| --- | --- | --- | --- | --- |
| `{{app_solution_spec_ref}}` | `service | web_app | mobile_app | worker | batch | other` | {{App 目的}} | {{入口}} | {{边界}} |

## 3. Domain 所属地图（Domain Ownership Map）

> 每个 active Specification Domain 必须恰好有一个 `owner`。表中所有角色均引用其所属 App-Domain Solution Spec；本表不直接创建或修改 App-Domain Role。

| Specification Domain | Owner App-Domain Solution Spec | 其他参与 App-Domain Specs | 校验状态 |
| --- | --- | --- | --- |
| `{{specification_domain_ref}}` | `{{owner_app_domain_spec_ref}}` | `{{participant_app_domain_spec_ref}} (client | projection | interaction)` | `valid | invalid` |

## 4. 跨 App 协作地图（Cross-App Collaboration Map）

> 本节汇总跨 App Contract 的协作语义与导航。具体 provider / consumer 实现事实位于关联的 App-Domain Solution Specs。

| Contract | Provider App-Domain Spec | Consumer App-Domain Specs | 相关 Domain | 目的与触发 | 语义状态 |
| --- | --- | --- | --- | --- | --- |
| `{{contract_ref}}` | `{{provider_app_domain_spec_ref}}` | `{{consumer_app_domain_spec_ref}}` | `{{specification_domain_ref}}` | {{目的与触发}} | `active | retired` |

## 5. 系统级约束与边界（System Constraints）

> 仅记录不能合理归属到单一 App 或单一 App-Domain Spec 的系统级约束。App 级和 Domain 级约束必须留在对应下层 Spec。

- **CST-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 约束类别：`security | data | operation | observability | resilience | compliance`
  - 约束：{{适用于整个系统的约束}}
  - 影响范围：{{相关 Apps、Domains 或 Contracts}}
  - 验证方式：{{如何确认约束被满足}}
  - 替代：`CST-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）
