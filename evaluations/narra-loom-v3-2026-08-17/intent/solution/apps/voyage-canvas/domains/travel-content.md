# Solution Spec：app-domain:voyage-canvas:travel-content

> 当前设计事实由 Published Solution Artifacts 的最新 resulting 快照生成。

- Spec ref：`app-domain:voyage-canvas:travel-content`
- 当前 revision：`1`

## CMP-RENDERER-CATALOG-001@1

- 类型：`component`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "注册版本化 list/map Renderer，验证选择并回退到 list。",
  "dependencies": [],
  "constraints": [
    "所有活动在两种结果中可导航",
    "map 只消费已有坐标且不生成路线"
  ]
}
```

## CMP-TRAVEL-CODEC-001@1

- 类型：`component`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "验证版本、结构、ID 唯一性、顺序、时间和坐标来源；返回冻结副本。",
  "dependencies": [],
  "constraints": [
    "有界输入",
    "拒绝未知核心字段",
    "确定性问题顺序"
  ]
}
```

## CMP-TRAVEL-CONVERTER-001@1

- 类型：`component`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "通过 ConversionPort 生成候选，失败后最多修复一次；地理增强失败只产生警告。",
  "dependencies": [
    "ConversionPort",
    "GeocodingPort",
    "CMP-TRAVEL-CODEC-001"
  ],
  "constraints": [
    "并发与总查找数有界",
    "原文结果不依赖增强成功"
  ]
}
```

## COV-TRAVEL-001@1

- 类型：`requirement_coverage`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "specification_refs": [
    "travel-content#REQ-TRAVEL-CONVERT-001@1",
    "travel-content#REQ-TRAVEL-PREVIEW-001@1"
  ],
  "realized_by": [
    "CMP-TRAVEL-CODEC-001",
    "CMP-TRAVEL-CONVERTER-001",
    "CMP-RENDERER-CATALOG-001"
  ],
  "verification": [
    "协议边界测试",
    "转换失败与单次修复测试",
    "Renderer 回退测试"
  ]
}
```

## DOM-TRAVEL-CONTENT-001@1

- 类型：`app_domain_solution_spec`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "specification_domain_ref": "travel-content",
  "role": "owner",
  "responsibility": "拥有旅行文档结构、语义验证、转换结果和 Renderer 选择规则。",
  "owned_state": [
    "TravelDocument value"
  ],
  "write_boundary": "只有验证成功的不可变文档可离开本 Domain"
}
```
