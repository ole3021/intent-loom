---
name: scope
description: 由 Kernel 根据身份、Profile、阶段、基线与人工授权计算最小读写、命令和图查询 allowlist。
---

# Scope

- **模式**：`automatic`；每次查询、执行和写入前复核。
- **输入**：workflow、agent、profile、stage、路由、目标、基线、动作、人工授权。
- **输出**：带 digest 的 read/write/command/graph-query allowlist，或拒绝原因。
- **拒绝**：身份/Profile/Stage 不匹配、范围无界、授权缺失或过期、默认禁止外部/破坏性操作。
- **边界**：不做业务判断、不校验候选、不签发授权、不执行实际操作。

权威细节：[`../_design/tools.md#scope`](../_design/tools.md#scope)。
