# Solution Stage Templates

本目录保存 Solution Stage 的持久化设计对象模板。模板定义当前 Solution Specs、发布 Artifact、Trace 与 Design Debt Register 的字段形态；生成后的项目文件写入 `intent/solution/`，不写回本目录。

所有 Stage、Container、Kind、缩写和标识符结构以根目录 [Naming and Abbreviation Registry](../../../NAMING.md) 为准；本目录不定义独立命名规则。

| 模板 | 用途 | 正式目标路径 |
| --- | --- | --- |
| [solution-landscape.md](./solution-landscape.md) | 当前系统的 App、Domain owner、Role 与跨 App 协作地图 | `intent/solution/landscape.md` |
| [app-solution-spec.md](./app-solution-spec.md) | 单个 App 的当前共享架构与设计 | `intent/solution/apps/{{app_slug}}/app-solution-spec.md` |
| [app-domain-solution-spec.md](./app-domain-solution-spec.md) | 单个 App 对单个 Specification Domain 的实现切片 | `intent/solution/apps/{{app_slug}}/domains/{{domain_slug}}.md` |
| [solution-artifact.yaml](./solution-artifact.yaml) | 一次 Publish 的不可变增量变更与 Implementation 交接 | `intent/solution/artifacts/{{artifact_id}}.yaml` |
| [solution-trace.json](./solution-trace.json) | Specification、Solution、Debt、Artifact 与实施工作之间的导航索引 | `intent/solution/trace.json` |
| [design-debt-register.yaml](./design-debt-register.yaml) | 独立持久化的后续设计跟进记录 | `intent/solution/design-debt-register.yaml` |

## 使用约束

- Publish 的原子发布集合是本次 Artifact、受影响 Solution Specs 与 Trace；正式读取与发布均经 Solution Repository。通用锁、暂存和故障恢复规则见 [Publication Transaction](../../../kernel/publication.md)。
- Solution Specs 是当前 Solution 设计的唯一权威；Artifact 只记录本次增量变更与 Implementation 交接。
- Trace 是派生、可重建的导航索引；不复制 Solution Spec、Artifact 或 Debt 正文。
- Design Debt Register 独立持久化，不属于 Solution Artifact 或 Solution Handoff；它使用自身的版本检查、锁与单文件原子替换。
- 未发布候选、Review、澄清与确认材料不写入这些正式目标路径。
- Solution Handoff 不是独立文件；它由 Published Solution Artifact、Artifact 明确列出的受影响 Solution Spec revisions 与本次范围的 Trace slice 组成。
- 模板中的 `{{...}}` 表示生成时必须替换的占位符；可选字段使用 `null` 或空数组表示尚无内容。

完整语义、流程、质量门禁与发布不变量以 [Solution Stage](../solution.md) 为准。
