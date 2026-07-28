# Clarify 输入输出契约

## 定位

`clarify-input` 与 `clarify-output` 是 Specifier、Clarify 和 Workflow 间的临时交换
格式。它们不进入正式 `loom/` 区域，也不替代人工确认或 Artifact Schema。

## 输入文件：`clarify-input.yaml`

| 字段 | 必需 | 含义 |
| --- | --- | --- |
| `request.id` | 是 | 本次澄清请求的临时标识。 |
| `request.intent_text` | 是 | 原始用户目标或已批准的 Evolution reentry 请求。 |
| `scope` | 是 | 已知的包含范围、排除范围和约束。未知值显式写为 `unknown`。 |
| `confirmed_facts` | 是 | 已批准 Artifact 或人工确认支持的事实，每项含来源。 |
| `known_assumptions` | 否 | 尚未确认但已经被提出的假设。 |
| `existing_artifacts` | 否 | 与本次范围相关的正式 Artifact 引用和摘要。 |
| `questions_already_answered` | 否 | 已回答问题，避免重复询问。 |

## 输出文件：`clarify-output.yaml`

| 字段 | 必需 | 含义 |
| --- | --- | --- |
| `status` | 是 | `ready`、`needs_clarification` 或 `blocked`。 |
| `confirmed_facts` | 是 | 可进入后续建模的事实及其来源。 |
| `assumptions` | 是 | 仍未确认的假设；不得作为事实使用。 |
| `questions` | 条件必需 | `needs_clarification` 时至少一项；每项含问题、原因和影响。 |
| `blocker` | 条件必需 | `blocked` 时说明缺少的输入或无法继续的原因。 |
| `next_action` | 是 | `proceed_to_model`、`ask_human` 或 `route_workflow`。 |

问题中的 `options` 只能帮助用户选择；它不是默认答案，也不表示 Agent 已做出业务决策。
