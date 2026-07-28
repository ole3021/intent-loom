---
name: run
description: 仅按批准 command profile 在隔离环境中启动显式 argv，并返回带环境与输入 digest 的观测结果。
---

# Run

- **模式**：`execute-request-only`；仅 Builder/Verifier 通过 Execute Skill 申请。
- **输入**：命令请求、身份、profile、cwd、argv、环境 allowlist、基线、资源限制、超时、额外授权。
- **输出**：退出状态、输出流、资源摘要、环境 digest、隔离目录差异、诊断。
- **拒绝**：命令/cwd/环境越权、资源上限缺失、Verification 写入、无法隔离，或外部/破坏性操作未获额外批准。
- **边界**：不选择检查、不重试/改写命令、不修改正式工作树、不创建 DLR/VER。

权威细节：[`../_design/tools.md#run`](../_design/tools.md#run)。
