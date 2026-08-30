# Validation Stage Templates

本目录保存 Validation Stage 的正式对象模板。生成后的项目文件写入 `intent/validation/`，不写回本目录。

所有 Stage、Container、Kind、缩写和标识符结构以根目录 [Naming and Abbreviation Registry](../../../NAMING.md) 为准；本目录不定义独立命名规则。

| 模板 | 用途 | 正式目标路径 |
| --- | --- | --- |
| [validation-artifact.yaml](./validation-artifact.yaml) | Confirm 后不可变的通过验收结果、Code Result 与证据引用 | `intent/validation/artifacts/{{artifact_id}}.yaml` |
| [validation-feedback.yaml](./validation-feedback.yaml) | 未通过或无法完成验证时，回传 Implementation 或 Solution 的独立反馈 | `intent/validation/feedback/{{feedback_id}}.yaml` |
| [validation-trace.json](./validation-trace.json) | 验证依据、Code Result、结果、证据与反馈之间的派生导航索引 | `intent/validation/trace.json` |

## 使用约束

- Publish 的原子发布集合是本次 Artifact 与 Trace；正式读取与发布均经 Validation Repository。通用锁、暂存和故障恢复规则见 [Publication Transaction](../../../kernel/publication.md)。
- `validation-artifact.yaml` 只定义已通过 Review 和 Confirm 的 Published Validation Artifact；未通过、阻塞或依据不足的结果必须写为独立 Feedback，不能伪装为通过 Artifact。
- Artifact 只记录 Implementation Handoff、Code Result、精确 Validation Basis、环境引用、验收结果、证据引用与限制；不复制代码、完整日志、上游 Specs 或环境 Secret。
- `validation-feedback.yaml` 独立持久化，不属于 Artifact 或 Validation Handoff；它必须明确回传 Implementation 或 Solution。`resolved` 必须引用与回传目标相符的新的完整 Handoff；仅人工修改状态不能闭合 Feedback。
- Trace 只保存可重建的引用和导航关系，不复制代码、证据正文、完整上游 Specs 或 Feedback 正文，也不裁决事实。
- Validation Handoff 不是独立文件；它由 Published Validation Artifact 与本次范围的 Validation Trace slice 组成。
- 模板中的 `{{...}}` 表示生成时必须替换的占位符；可选字段使用 `null` 或空数组表示尚无内容。

完整语义、流程、质量门禁与发布不变量以 [Validation Stage](../validation.md) 为准。
