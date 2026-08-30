# Domain Spec：publication

> 本文档由 Published Artifact 的当前 resulting Sources 生成。retired Source 仅用于追溯，下游不得据此构建能力。

- Domain slug：`publication`
- 领域责任：由当前 Sources 解释生成
- 领域边界依据：核心业务对象及其相对独立的生命周期

## 核心业务对象与生命周期

### OBJ-PUBLICATION-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-002`

```json
{
  "name": "分享发布物",
  "business_definition": "从已验证旅行作品创建的匿名、非公开索引、不可变分享快照。",
  "lifecycle_states": [
    "不存在",
    "可访问",
    "已删除"
  ],
  "state_transition_triggers": [
    "确认发布",
    "凭安全删除凭证删除"
  ]
}
```

## 业务规则与需求

### REQ-MACHINE-PUBLISH-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-004`、`ART-20260816-001#FRG-005`、`ART-20260816-001#FRG-007`

```json
{
  "statement": "外部 AI 客户端必须能读取版本化格式约束，并在用户确认后通过受保护的机器接口幂等发布。",
  "applicability": "外部 AI 客户端构造和发布旅行作品时。",
  "acceptance_facts": [
    "客户端可发现格式身份、约束和示例",
    "发布工具只接受有效旅行作品",
    "调用方仅在收到完整成功回执后宣称已发布",
    "高成本操作受到输入与调用边界保护"
  ],
  "failure_boundary": "用户确认本身不等于发布成功。"
}
```

### REQ-PUBLISH-DELETE-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-002`、`ART-20260816-001#FRG-006`

```json
{
  "statement": "匿名访问者只能使用对应安全删除凭证删除发布物。",
  "applicability": "删除一个现有分享发布物时。",
  "acceptance_facts": [
    "正确凭证使发布物不可再访问",
    "错误凭证不能删除发布物",
    "删除凭证不作为公开内容展示"
  ],
  "failure_boundary": null
}
```

### REQ-PUBLISH-IMMUTABLE-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-002`、`ART-20260816-001#FRG-003`、`ART-20260816-001#FRG-004`、`ART-20260816-001#FRG-005`

```json
{
  "statement": "确认发布必须创建一个匿名、非公开索引且不可变的分享快照，并对同一语义请求保持幂等。",
  "applicability": "用户明确确认发布且旅行作品有效时。",
  "acceptance_facts": [
    "首次成功返回可访问分享标识和删除凭证",
    "同一发布请求重放返回同一发布物",
    "响应丢失后的重试不会创建第二个发布物",
    "翻译或其他增强不可用时仍可发布原文",
    "未确认或冲突请求不会报告发布成功"
  ],
  "failure_boundary": "无法证明持久化成功时不得返回成功回执。"
}
```

## 验收标准

### AC-PUBLISH-RESILIENT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "preconditions": [
    "原文旅行作品已通过验证",
    "用户已确认发布"
  ],
  "trigger": "翻译或其他增强不可用时发布",
  "expected_result": "系统创建原文不可变发布物并明确本地化回退状态",
  "covered_requirements": [
    "REQ-PUBLISH-IMMUTABLE-001"
  ]
}
```

## 跨领域关联

### XD-PUBLISH-RESILIENT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "related_xd_ids": [
    "travel-content#XD-TRAVEL-RESILIENT-001",
    "localization#XD-LOCALIZE-RESILIENT-001"
  ],
  "relation_type": "dependency",
  "business_objective": "外部增强失败时仍可预览和发布原文旅行作品。",
  "trigger_condition": "确认发布时增强内容不可用。",
  "local_contribution": "publication 接受已验证原文并显式保存或返回本地化回退状态。",
  "local_requirements": [
    "REQ-PUBLISH-IMMUTABLE-001"
  ],
  "local_acceptance_criteria": [
    "AC-PUBLISH-RESILIENT-001"
  ]
}
```

> 本文档不包含架构、模块、接口、存储、消息、部署或实现步骤。
