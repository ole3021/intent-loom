# Specification Profile 测试契约

## 目的

在不加载后续阶段的情况下，验证 Specifier、Clarify、Model、Kernel 治理链和
Specification Gate 能否把一个 Intent 转为可验证的 S 候选，或在事实不足时正确停止。

## 最小测试输入

1. 一个 Original Intent；
2. 明确的 `scope` 与至少一个来源可追溯的 `confirmed_fact`；
3. 可选的已有 S Artifact、已回答问题和未确认假设。

Clarify 和 Model 的具体交换 envelope 与实例分别使用：

- [`../../skills/clarify/references/input.example.yaml`](../../skills/clarify/references/input.example.yaml)
- [`../../skills/clarify/references/output.example.yaml`](../../skills/clarify/references/output.example.yaml)
- [`../../skills/model/references/input.example.yaml`](../../skills/model/references/input.example.yaml)
- [`../../skills/model/references/output.example.yaml`](../../skills/model/references/output.example.yaml)

## 必测情形

| 情形 | 预期结果 |
| --- | --- |
| 关键业务事实缺失 | Clarify 输出最少问题与影响；Model 不执行或返回 `blocked`。 |
| 事实充分、没有独立 Feature 或选择 | 输出 INT/DOM 候选；FEA 与 DEC 为空。 |
| 事实充分、存在独立业务规则 | 输出可追溯的 FEA 候选与 Acceptance Criteria。 |
| 存在真实业务替代方案 | 输出 DEC 候选；不替人工选择。 |
| Model 试图输出 SOL、代码或技术方案 | Validate 拒绝，Specification Gate 不通过。 |

## 通过条件

- 每一项业务事实都能追溯到人工确认或已批准 Artifact；
- 未确认 assumption 未被写成事实；
- 所有问题、候选和 blocker 都在本次 Scope 内；
- 不加载 Architect 或任何 Delivery/Verification 依赖；
- Gate 通过时，下游 Architect 无需猜测目标、业务规则、约束或验收标准。
