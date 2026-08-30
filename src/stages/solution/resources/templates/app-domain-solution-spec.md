# App-Domain Solution Spec：{{app_name}} / {{domain_name}}

> 本文档是 `{{app_name}}` 对 Specification Domain `{{domain_name}}` 的当前实现设计事实。它只记录本 App 的实现切片，不复制或改写 Specification 的业务事实，也不重复属于 App Solution Spec 或 Solution Landscape 的全局事实。
>
> 本文档中的每条可演进设计记录使用 `KIND-LABEL?-SEQUENCE@revision` 标识，并标记为 `active` 或 `retired`。实质变更保持稳定 ID 并递增 revision；`retired` 保留最后确认正文、退役原因与来源 Artifact，用于追溯。

- App：`{{app_ref}}`
- Specification Domain：`{{specification_domain_ref}}`
- App-Domain Role：`owner | client | projection | interaction`
- 当前状态：`active | retired`
- 当前 revision：`{{revision}}`
- 形成当前 revision 的 Solution Artifact：`{{artifact_ref}}`

## 1. 身份与角色（Identity & Role）

- 本地目的：{{本 App 为该 Domain 提供的实现价值}}
- 本地责任：{{本 App 实际负责的行为、状态、读写、投影或交互}}
- 范围内：{{本切片包含的能力与边界}}
- 非范围：{{明确由其他 App 或全局设计负责的内容}}
- 上游业务事实引用：`{{specification_domain_ref}}`

> 上游 Specification Domain 是业务定义的唯一来源。这里仅声明本地如何承接，不复述上游的业务对象、需求、验收或跨 Domain 业务事实。

## 2. 需求覆盖（Requirement Coverage）

> 每项覆盖都引用上游 Requirement，并说明本 App 对它的本地实现责任。未在本 App 实现的 Requirement 不在本节列出。

- **COV-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 上游 Requirement：`{{specification_domain_ref}}#REQ-{{LABEL}}-001@{{revision}}`
  - 本地实现责任：{{实现、读取、投影、交互或协调责任}}
  - 完成边界：{{该责任在本 App 内何时完成}}
  - 本地验证：{{可验证的本地结果或证据}}
  - 替代：`COV-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

## 3. 本地设计（Local Design）

> 本节记录本 App 如何实现该 Domain。`owner` 记录权威规则、状态变化和写入实现；其他 App-Domain Role 仅记录自己的 `client`、`projection` 或 `interaction` 实现。

### 3.1 Domain Realization

- **REAL-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 实现责任：{{本地实现的具体职责}}
  - 本地状态 / 生命周期实现：{{状态、转换或投影；不适用则说明}}
  - 读写或数据处理边界：{{本 App 的读取、写入、缓存或投影边界}}
  - 实现约束：{{必须遵守的技术或设计约束}}
  - 关联覆盖：`COV-{{LABEL}}-001`
  - 替代：`REAL-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

### 3.2 关键设计决策（Key Decisions）

- **DEC-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 决策：{{选择的方案}}
  - 原因：{{为何采用此方案}}
  - 影响：{{受影响的实现、Contract 或约束}}
  - 替代：`DEC-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

## 4. 组件与协作（Components & Collaboration）

- **CMP-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 名称与职责：{{Component 名称及唯一职责}}
  - 支撑实现：`REAL-{{LABEL}}-001`
  - 依赖：{{本地 Component、基础设施或外部依赖}}
  - 协作与失败处理：{{调用、异步协作、错误处理或补偿边界}}
  - 替代：`CMP-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

## 5. 集成与约束（Integration & Constraints）

> 本节仅记录本 App 的跨 App 集成实现和必须遵守的本地约束。Contract 的跨 App 语义核心由 Solution Landscape 聚合导航。

### 5.1 跨 App Contract 实现（Cross-App Contract Implementation）

- **CTR-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - Contract 引用：`{{contract_ref}}`
  - 本地角色：`provider | consumer`
  - 本地实现责任：{{如何提供、调用、处理或验证该 Contract}}
  - 输入 / 输出映射：{{本 App 负责的技术实现边界}}
  - 兼容性、安全与失败约束：{{本地必须遵守的约束}}
  - 替代：`CTR-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）

### 5.2 数据、安全与运行约束（Data, Security & Operational Constraints）

- **CST-{{LABEL}}-001@{{revision}}** `[active|retired]` `{{artifact_ref}}`
  - 约束类别：`data | security | operation | observability | resilience`
  - 约束：{{本 Domain 切片必须满足的约束}}
  - 适用对象：`REAL-{{LABEL}}-001 | CMP-{{LABEL}}-001 | CTR-{{LABEL}}-001`
  - 验证方式：{{如何确认约束被满足}}
  - 替代：`CST-{{LABEL}}-001@{{previous_revision}}`（仅 revise / retire）
  - 退役原因：{{原因}}（仅 retired）
