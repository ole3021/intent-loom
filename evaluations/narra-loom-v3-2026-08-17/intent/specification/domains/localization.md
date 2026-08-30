# Domain Spec：localization

> 本文档由 Published Artifact 的当前 resulting Sources 生成。retired Source 仅用于追溯，下游不得据此构建能力。

- Domain slug：`localization`
- 领域责任：由当前 Sources 解释生成
- 领域边界依据：核心业务对象及其相对独立的生命周期

## 核心业务对象与生命周期

### OBJ-LOCALIZATION-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-003`

```json
{
  "name": "旅行作品本地化版本",
  "business_definition": "与源旅行作品结构一致、面向中文或英文访问者的按需内容版本。",
  "lifecycle_states": [
    "缺失",
    "处理中",
    "可用",
    "失败"
  ],
  "state_transition_triggers": [
    "请求另一语言",
    "生成成功",
    "生成失败",
    "明确重试"
  ]
}
```

## 业务规则与需求

### REQ-LOCALIZE-FALLBACK-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`
- 来源：`ART-20260816-001#FRG-003`、`ART-20260816-001#FRG-007`

```json
{
  "statement": "中文或英文版本按需生成，必须保持旅行结构；生成失败时继续提供原文并明确回退状态。",
  "applicability": "创作者或访问者请求不同于源内容的支持语言时。",
  "acceptance_facts": [
    "可用译文保持活动身份、顺序与非文本事实",
    "处理中、失败或缺失均返回原文而非伪译文",
    "访问者可识别当前语言和是否回退",
    "外部翻译不可用不阻止原文发布"
  ],
  "failure_boundary": "不完整、结构改变或明显无效的译文不得保存为可用版本。"
}
```

## 验收标准

### AC-LOCALIZE-RESILIENT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "preconditions": [
    "有效原文旅行作品存在"
  ],
  "trigger": "请求另一支持语言但译文不可用",
  "expected_result": "返回原文及可识别的处理中、失败或缺失状态",
  "covered_requirements": [
    "REQ-LOCALIZE-FALLBACK-001"
  ]
}
```

## 跨领域关联

### XD-LOCALIZE-RESILIENT-001@1

- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "related_xd_ids": [
    "travel-content#XD-TRAVEL-RESILIENT-001",
    "publication#XD-PUBLISH-RESILIENT-001"
  ],
  "relation_type": "dependency",
  "business_objective": "外部增强失败时仍可预览和发布原文旅行作品。",
  "trigger_condition": "请求另一语言但译文不可用。",
  "local_contribution": "localization 公开处理中、失败或缺失状态且不制造伪译文。",
  "local_requirements": [
    "REQ-LOCALIZE-FALLBACK-001"
  ],
  "local_acceptance_criteria": [
    "AC-LOCALIZE-RESILIENT-001"
  ]
}
```

> 本文档不包含架构、模块、接口、存储、消息、部署或实现步骤。
