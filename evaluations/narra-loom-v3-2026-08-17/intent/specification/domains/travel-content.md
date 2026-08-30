# Domain Spec：travel-content

> 本文档由 Published Artifact 的当前 resulting Sources 生成。retired Source 仅用于追溯，下游不得据此构建能力。

- Domain slug：`travel-content`
- 领域责任：由当前 Sources 解释生成
- 领域边界依据：核心业务对象及其相对独立的生命周期

## 核心业务对象与生命周期

### OBJ-TRAVEL-WORK-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-001`

```json
{
  "name": "旅行作品",
  "business_definition": "由创作者输入形成、可验证并可选择展示方式的完整旅行计划。",
  "lifecycle_states": [
    "待转换",
    "可预览",
    "已发布"
  ],
  "state_transition_triggers": [
    "提交旅行计划",
    "转换并验证成功",
    "确认发布"
  ]
}
```

## 业务规则与需求

### REQ-TRAVEL-CONVERT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-001`、`ART-20260816-001#FRG-007`

```json
{
  "statement": "系统必须将有界的 Markdown 或纯文本输入转换为结构化旅行作品，并拒绝不可信或无效的结构。",
  "applicability": "创作者提交非空旅行计划时。",
  "acceptance_facts": [
    "有效输入产生结构化且可验证的旅行作品",
    "超限或无效结构不会成为可预览作品",
    "本地替代能力可在无外部服务时执行同一业务流程"
  ],
  "failure_boundary": "转换失败时返回明确失败，不产生有效作品。"
}
```

### REQ-TRAVEL-PREVIEW-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-002`、`ART-20260816-001#FRG-003`、`ART-20260816-001#FRG-006`

```json
{
  "statement": "创作者必须能以列表或地图检查完整行程，且地图只呈现已有位置而不声称提供路线导航。",
  "applicability": "旅行作品通过验证并进入预览时。",
  "acceptance_facts": [
    "列表视图呈现全部行程活动",
    "地图视图不丢失没有坐标的活动",
    "展示能力不可用时仍有明确可用的回退视图"
  ],
  "failure_boundary": "地图或地理编码不可用不得阻止列表预览。"
}
```

## 验收标准

### AC-TRAVEL-RESILIENT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "preconditions": [
    "旅行作品已通过验证"
  ],
  "trigger": "外部增强不可用时进入预览",
  "expected_result": "创作者仍看到完整原文列表并识别增强失败",
  "covered_requirements": [
    "REQ-TRAVEL-PREVIEW-001"
  ]
}
```

## 跨领域关联

### XD-TRAVEL-RESILIENT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "related_xd_ids": [
    "publication#XD-PUBLISH-RESILIENT-001",
    "localization#XD-LOCALIZE-RESILIENT-001"
  ],
  "relation_type": "dependency",
  "business_objective": "外部增强失败时仍可预览和发布原文旅行作品。",
  "trigger_condition": "旅行作品预览或发布时增强内容不可用。",
  "local_contribution": "travel-content 保持已验证的原文旅行作品和可用列表预览。",
  "local_requirements": [
    "REQ-TRAVEL-PREVIEW-001"
  ],
  "local_acceptance_criteria": [
    "AC-TRAVEL-RESILIENT-001"
  ]
}
```

> 本文档不包含架构、模块、接口、存储、消息、部署或实现步骤。
