# App Solution Spec：{{app_name}}

> 本文档是 `{{app_name}}` 的当前 App 级实现设计事实。它记录只属于整个 App 的边界、共享设计与 Domain 组成；具体业务 Domain 的本地实现事实只记录在其嵌套的 App-Domain Solution Specs 中，不在本文档重复。
>
> 本文档中的每条可演进设计记录使用 `KIND-LABEL?-SEQUENCE@revision` 标识，并标记为 `active` 或 `retired`。实质变更保持稳定 ID 并递增 revision；`retired` 保留最后确认正文、退役原因与来源 Artifact，用于追溯。

- App：`APP-{{LABEL}}-001@{{revision}}`
- App 类型：{{service | web_app | mobile_app | worker | batch | other}}
- 当前状态：`active | retired`
- 当前 revision：`{{revision}}`
- 形成当前 revision 的 Solution Artifact：`{{artifact_ref}}`

## 1. 身份与目的（Identity & Purpose / App Profile）

- App 目的：{{此 App 存在的价值与主要服务对象}}
- App 责任：{{属于整个 App 的唯一职责}}
- 范围内：{{本 App 承担的能力范围}}
- 非范围：{{明确不由本 App 承担的内容}}
- 主要使用者 / 调用者：{{用户、App 或外部系统}}

## 2. App 边界（App Boundary / Runtime Boundary）

### 2.1 入口与交互边界

- 入口：{{用户界面、API、事件消费者、任务入口或其他入口}}
- 对外输出：{{本 App 提供的能力或可观察结果}}
- 交互边界：{{本 App 与其他 App 或外部系统的高层边界；详细 Domain Contract 见相关 App-Domain Spec}}

### 2.2 交付与运行边界

- 交付单元：{{可独立构建、发布或部署的边界}}
- 运行形态：{{同步服务、客户端、异步 Worker、批处理等}}
- 运行依赖：{{仅 App 级共享依赖；Domain 特定依赖留在 App-Domain Spec}}
- 可用性 / 容错边界：{{App 级运行责任与限制}}

## 3. App 级共享设计（Shared App Design / Architecture & Governance）

> 本节只记录多个 Domain 切片共用，或无法合理归属于单一 Domain 切片的设计。单一 Domain 的实现应留在对应 App-Domain Solution Spec。

### 3.1 共享 Components 与基础设施

- **CMP-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 名称与职责：{{跨多个 Domain 切片的共享 Component 或基础设施}}
  - 服务对象：{{相关 App-Domain Specs 或 App 级能力}}
  - 依赖与协作：{{依赖、调用方式与协作边界}}
  - 替代：`CMP-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

### 3.2 App 级约束与关键决策

- **CST-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 约束类别：`data | security | operation | observability | resilience`
  - 约束：{{适用于整个 App 或多个 Domain 切片的约束}}
  - 验证方式：{{如何确认约束被满足}}
  - 替代：`CST-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

- **DEC-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 决策：{{App 级共享设计选择}}
  - 原因：{{为何采用此方案}}
  - 影响：{{受影响的 App 边界、共享设计或 App-Domain Specs}}
  - 替代：`DEC-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

## 4. Domain 组成（Domain Composition / Capability Map）

> 本节是导航与组织关系：每行引用一个属于本 App 的 App-Domain Solution Spec。它不复制该切片的业务事实、需求覆盖或本地实现设计。

| App-Domain Solution Spec | Specification Domain | App-Domain Role | 本 App 的能力贡献 | 依赖的本 App 切片 |
| --- | --- | --- | --- | --- |
| `{{app_domain_spec_ref}}` | `{{specification_domain_ref}}` | `owner | client | projection | interaction` | {{本 App 在该 Domain 上提供的能力}} | {{可选引用}} |

> 同一个 Specification Domain 可以在多个 App 中存在切片；本 App 只列出属于自己的切片。每个 active Domain 的唯一 `owner` 由 Solution Landscape 聚合校验。
