# Specification 数据模型

本页是 Specification Base 与增量 Artifact 的作者指南。Zod schema 仍是运行时校验的唯一来源；本页用 YAML 和字段表说明作者实际应如何组织内容。

## 设计边界

* **Base** 是项目当前已接受的 Specification 快照；作者不管理 Base 历史或独立版本。
* **Artifact** 是一轮 Intent 对当前 Base 的受治理增量。
* Kernel 负责并发冲突保护、持久化快照和向下游固定交接；作者只提供合法的 Artifact。
* Solution 读取同一次发布产生的 Artifact 与 Base，不能用其中一个替代另一个。

## 文档关系

```text
当前 Base + 本轮 Artifact --物化并通过 Gate--> 新当前 Base
                   \---------------------------> Specification Handover --> Solution
```

`metadata` 保存来源、决策和假设；`concepts` 按业务概念分组保存可追踪的业务项。业务项的 `kind` 表示阅读视图：
`outcome`、`capability`、`requirement`、`business-rule`、`constraint` 或 `acceptance-criterion`。

## 字段速查

| 位置 | 字段 | 含义 |
| --- | --- | --- |
| Base | `concepts` | 当前有效业务知识，按稳定的 Concept ID 分组。 |
| Base | `metadata.sources` | 用户输入、确认、文档或研究等事实来源。 |
| Base | `metadata.decisions` | 已提出、接受或被替代的明确取舍。 |
| Base | `metadata.assumptions` | 尚待验证的前提及验证计划。 |
| Item | `sourceRefs` | 此业务项依据的来源，至少一项。 |
| Item | `decisionRefs` / `assumptionRefs` | 相关取舍与前提。 |
| Item | `relations` | 与其他业务项的依赖、约束、验证或冲突关系。 |
| Artifact | `intentInputs` | 本轮经过确认的意图单元，不把 Agent 推断当作用户事实。 |
| Artifact | `metadata.decisionChanges` / `assumptionChanges` | 对现有 Decision 或 Assumption 的最小补丁与影响链。 |
| Artifact | `conceptChanges` | 按 Concept 分组的新增、修改与退役操作。 |
| Operation | `impact` | 本次操作影响的 Intent、来源、决策、假设与业务项。 |

## 当前 Base 完整示例

Base 由系统创建并维护为当前快照。作者不填写快照版本、创建时间或 Base ID；这些由 Kernel 的发布记录负责。

```yaml
schemaVersion: intent-loom.specification-base/v1
governance: { lastArtifactId: SPA-member-002, materializerVersion: "1" }
metadata:
  sources:
    - id: SRC-brief-001
      kind: user-input
      locator: intent://member-classes
      description: 用户提出会员课程管理需求
      governance: { introducedByArtifact: SPA-member-001 }
    - id: SRC-confirm-002
      kind: confirmation
      locator: confirmation://revenue-by-store
      description: 用户确认门店维度的营收汇总
      governance: { introducedByArtifact: SPA-member-002 }
  decisions:
    - id: DEC-store-summary
      statement: 营收按门店和自然月汇总
      rationale: 满足门店经营比较需求
      status: accepted
      sourceRefs: [SRC-confirm-002]
      governance: { introducedByArtifact: SPA-member-002 }
  assumptions: []
concepts:
  - id: CON-membership
    name: 会员课程
    summary: 会员购买、预约和消费课程的业务规则
    sourceRefs: [SRC-brief-001]
    governance: { introducedByArtifact: SPA-member-001 }
    items:
      - id: ITEM-course-consumption
        kind: requirement
        title: 记录课程消费
        statement: 系统必须记录会员每次已完成的课程消费。
        status: active
        sourceRefs: [SRC-brief-001]
        decisionRefs: []
        assumptionRefs: []
        relations: []
        governance: { introducedByArtifact: SPA-member-001, lastModifiedByArtifact: SPA-member-001 }
  - id: CON-revenue
    name: 门店营收
    summary: 按门店和时间范围查看课程收入
    sourceRefs: [SRC-confirm-002]
    governance: { introducedByArtifact: SPA-member-002 }
    items:
      - id: ITEM-monthly-store-revenue
        kind: capability
        title: 查看门店月度营收
        statement: 经营人员可以查看每个门店按自然月汇总的课程营收。
        status: active
        sourceRefs: [SRC-confirm-002]
        decisionRefs: [DEC-store-summary]
        assumptionRefs: []
        relations: [{ type: depends-on, itemRef: ITEM-course-consumption }]
        governance: { introducedByArtifact: SPA-member-002, lastModifiedByArtifact: SPA-member-002 }
```

## 增量 Artifact 完整示例

Artifact 不复制整个 Base；它只记录本轮确认了什么、为什么，以及需要对哪个 Concept 做何种变更。

```yaml
schemaVersion: intent-loom.specification-artifact/v1
artifactId: SPA-member-002
createdAt: 2026-08-04T10:00:00Z
intentInputs:
  - id: INI-store-revenue
    summary: 用户希望按门店查看每月课程营收
    sourceRefs: [SRC-confirm-002]
metadata:
  sources:
    - id: SRC-confirm-002
      kind: confirmation
      locator: confirmation://revenue-by-store
      description: 用户确认门店和自然月两个汇总维度
  decisions:
    - id: DEC-store-summary
      statement: 营收按门店和自然月汇总
      rationale: 满足门店经营比较需求
      status: accepted
      sourceRefs: [SRC-confirm-002]
  assumptions: []
conceptChanges:
  - conceptId: CON-revenue
    concept:
      name: 门店营收
      summary: 按门店和时间范围查看课程收入
      sourceRefs: [SRC-confirm-002]
    add:
      - item:
          id: ITEM-monthly-store-revenue
          kind: capability
          title: 查看门店月度营收
          statement: 经营人员可以查看每个门店按自然月汇总的课程营收。
          sourceRefs: [SRC-confirm-002]
          decisionRefs: [DEC-store-summary]
          assumptionRefs: []
          relations: [{ type: depends-on, itemRef: ITEM-course-consumption }]
        impact:
          intentInputRefs: [INI-store-revenue]
          sourceRefs: [SRC-confirm-002]
          decisionRefs: [DEC-store-summary]
          assumptionRefs: []
          impactedItemRefs: [ITEM-course-consumption]
    modify: []
    retire: []
```

## 元数据和 Concept 的后续演进

后续 Artifact 不复制已有记录，而是以最小补丁更新它们。`metadata.sources` 只能增加：事实来源
不可被悄悄改写。Decision 可以修改文字、依据、来源或改为 `superseded`；Assumption 可以修改文字、
验证计划、来源或改为 `validated` / `invalidated`。Concept 的 `conceptPatch` 可以修改名称、摘要和
来源关联。每个这些变化均必须包含 `impact`，以保留本轮 Intent 和证据的追溯链。

```yaml
schemaVersion: intent-loom.specification-artifact/v1
artifactId: SPA-member-003
createdAt: 2026-08-04T11:00:00Z
intentInputs:
  - id: INI-revenue-confirmed
    summary: 用户确认营收按支付完成日归属，原假设不成立
    sourceRefs: [SRC-confirm-003]
metadata:
  sources:
    - id: SRC-confirm-003
      kind: confirmation
      locator: confirmation://payment-date
      description: 用户确认收入归属日期规则
  decisions: []
  assumptions: []
  decisionChanges:
    - id: DEC-store-summary
      patch:
        statement: 营收按门店、自然月和支付完成日汇总
        sourceRefs: [SRC-confirm-003]
      impact:
        intentInputRefs: [INI-revenue-confirmed]
        sourceRefs: [SRC-confirm-003]
        decisionRefs: [DEC-store-summary]
        assumptionRefs: [ASM-consumption-date]
        impactedItemRefs: [ITEM-monthly-store-revenue]
  assumptionChanges:
    - id: ASM-consumption-date
      patch:
        status: invalidated
        sourceRefs: [SRC-confirm-003]
      impact:
        intentInputRefs: [INI-revenue-confirmed]
        sourceRefs: [SRC-confirm-003]
        decisionRefs: [DEC-store-summary]
        assumptionRefs: [ASM-consumption-date]
        impactedItemRefs: [ITEM-monthly-store-revenue]
conceptChanges:
  - conceptId: CON-revenue
    conceptPatch:
      summary: 按门店、自然月和支付完成日查看课程收入
      sourceRefs: [SRC-confirm-003]
    add: []
    modify:
      - itemId: ITEM-monthly-store-revenue
        patch:
          statement: 经营人员可以查看每个门店按自然月和支付完成日汇总的课程营收。
          sourceRefs: [SRC-confirm-003]
        impact:
          intentInputRefs: [INI-revenue-confirmed]
          sourceRefs: [SRC-confirm-003]
          decisionRefs: [DEC-store-summary]
          assumptionRefs: [ASM-consumption-date]
          impactedItemRefs: []
    retire: []
```

## 多轮组织规则

第一轮为新 Concept 填写 `concept` 描述并用 `add` 写入首批业务项。后续轮次引用相同 `conceptId`，不再重复声明 `concept`；用 `conceptPatch` 修订 Concept，用 `modify` 提交最小 Item 字段补丁，用 `retire` 标记已废弃业务项。每个操作都必须有 `impact`，将变更连回本轮 Intent 与其证据。Artifact 通过 Gate 后，物化器更新当前 Base；Kernel 固定该 Base 快照并与 Artifact 一同交给 Solution。
