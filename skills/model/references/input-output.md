# Model 输入输出契约

## 定位

`model-input` 与 `model-output` 是 Specifier、Model 和 Workflow 间的临时交换格式。
它们不进入正式 `loom/` 区域，也不替代正式 Artifact Schema。

## 输入文件：`model-input.yaml`

| 字段 | 必需 | 含义 |
| --- | --- | --- |
| `request.id` | 是 | 本次建模请求的临时标识。 |
| `intent` | 是 | 已澄清的用户目标和范围。 |
| `confirmed_facts` | 是 | 只可作为业务事实建模的确认内容及来源。 |
| `constraints` | 是 | 已确认的业务、合规或范围约束。 |
| `clarification_status` | 是 | Clarify 的结果；关键未决问题存在时不可为 `ready`。 |
| `existing_artifacts` | 否 | 本次范围相关的正式 S 阶段 Artifact。 |
| `assumptions` | 否 | 仍未确认的假设；输出中必须继续保持未确认。 |

## 输出文件：`model-output.yaml`

| 字段 | 必需 | 含义 |
| --- | --- | --- |
| `status` | 是 | `candidate` 或 `blocked`。 |
| `intent_candidate` | 条件必需 | 新建或更新 INT 候选。 |
| `domain_candidates` | 是 | DOM 候选列表；每项包含来源。 |
| `feature_candidates` | 是 | FEA 候选列表；无独立 Feature 时为空数组。 |
| `decision_candidates` | 是 | DEC 候选列表；无真实选择时为空数组。 |
| `assumptions` | 是 | 保留未确认假设及其影响。 |
| `blocker` | 条件必需 | `blocked` 时说明缺少的确认或输入。 |

字段名描述的是候选类型，不预设未来正式 Artifact 的字段 Schema。
