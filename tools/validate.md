---
name: validate
description: 对 candidate 或写后快照执行确定性 Schema、ID、Reference、State、Path、Scope 与基线不变量校验。
---

# Validate

- **模式**：写前、写后、Gate 前 `automatic`；阶段 Agent 可 `requestable` 查询本范围诊断。
- **输入**：candidate 或写后快照、Schema、Index、Graph、Scope、digest、规则版本。
- **输出**：逐项 pass/fail、规则 ID、位置、validation digest。
- **拒绝**：强制规则失败、Index/基线过期、Scope 不匹配、诊断不完整或规则版本不支持。
- **边界**：不判断业务质量、不替人接受风险、不通过 Gate、不写正式区。

权威细节：[`../_design/tools.md#validate`](../_design/tools.md#validate)。
