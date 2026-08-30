# Implementation Stage Templates

本目录保存 Implementation Stage 的设计模板。模板定义正式实施记录与派生索引的字段形态；生成后的项目文件写入 `intent/implementation/`，不写回本目录。

所有 Stage、Container、Kind、缩写和标识符结构以根目录 [Naming and Abbreviation Registry](../../../NAMING.md) 为准；本目录不定义独立命名规则。

| 模板 | 用途 | 正式目标路径 |
| --- | --- | --- |
| [implementation-artifact.yaml](./implementation-artifact.yaml) | Publish 后不可变的实施变更、代码位置与技术验证记录 | `intent/implementation/artifacts/{{artifact_id}}.yaml` |
| [implementation-feedback.yaml](./implementation-feedback.yaml) | 阻止忠实实施、需要新的 Solution 变更的独立反馈 | `intent/implementation/feedback/{{feedback_id}}.yaml` |
| [implementation-trace.json](./implementation-trace.json) | Solution、实施工作、代码位置、验证和反馈之间的派生导航索引 | `intent/implementation/trace.json` |

## 使用约束

- Publish 的原子发布集合是本次 Artifact 与 Trace；正式读取与发布均经 Implementation Repository。通用锁、暂存和故障恢复规则见 [Publication Transaction](../../../kernel/publication.md)。
- `implementation-artifact.yaml` 只定义 Published Implementation Artifact；未发布 Candidate、Review、澄清与执行材料不写入正式 Artifact 路径。
- Artifact 只记录 Solution Handoff、Code Baseline、Code Result、实施工作、代码位置、变更摘要、验证证据与限制；不复制代码正文、文件快照或 patch。Code Result 必须可解析并可追溯至 Code Baseline。
- `implementation-feedback.yaml` 独立持久化，不属于 Artifact 或 Implementation Handoff；它使用自身的版本检查、锁与单文件原子替换，不修改 Solution Specs，也不替代新的 Solution Intent。`resolved` 必须引用新的完整 Solution Handoff；仅人工修改状态不能闭合 Feedback。
- Trace 只保存可重建的引用与导航关系，包括 Artifact 至 Code Baseline / Code Result 的导航；不复制代码、测试报告、Solution Spec 或 Feedback 正文，也不裁决设计或代码事实。
- Implementation Handoff 不是独立文件；它由 Published Implementation Artifact 与本次范围的 Implementation Trace slice 组成。
- 模板中的 `{{...}}` 表示生成时必须替换的占位符；可选字段使用 `null` 或空数组表示尚无内容。

完整语义、流程、质量门禁与发布不变量以 [Implementation Stage](../implementation.md) 为准。
