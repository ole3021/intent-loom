# Solution Spec：app-domain:voyage-canvas:localization

> 当前设计事实由 Published Solution Artifacts 的最新 resulting 快照生成。

- Spec ref：`app-domain:voyage-canvas:localization`
- 当前 revision：`1`

## CMP-LOCALIZATION-SERVICE-001@1

- 类型：`component`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "提取受控文本单元、调用 TranslationPort、重建并验证候选；失败返回明确回退视图。",
  "dependencies": [
    "TranslationPort",
    "CMP-TRAVEL-CODEC-001"
  ],
  "constraints": [
    "不翻译身份、顺序、日期、时间和坐标",
    "不持久化部分译文",
    "失败不影响原文"
  ]
}
```

## COV-LOCALIZATION-001@1

- 类型：`requirement_coverage`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "specification_refs": [
    "localization#REQ-LOCALIZE-FALLBACK-001@1"
  ],
  "realized_by": [
    "CMP-LOCALIZATION-SERVICE-001",
    "CTR-TRANSLATION-PORT-001"
  ],
  "verification": [
    "结构保持测试",
    "翻译失败原文回退",
    "状态可观察测试"
  ]
}
```

## CTR-TRANSLATION-PORT-001@1

- 类型：`contract`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "purpose": "按稳定单元 ID 批量翻译受控文本。",
  "input": "sourceLocale、targetLocale 和有界文本单元",
  "output": "同一完整 ID 集合的非空译文",
  "failure": "超时、不可用或形态不符均为非阻断失败"
}
```

## DOM-LOCALIZATION-001@1

- 类型：`app_domain_solution_spec`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "specification_domain_ref": "localization",
  "role": "owner",
  "responsibility": "拥有本地化状态、结构等价校验和原文回退事实。",
  "owned_state": [
    "Localization status and document"
  ],
  "write_boundary": "只有完整、结构等价且目标语言合理的版本可标记 ready"
}
```
