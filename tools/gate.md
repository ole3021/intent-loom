---
name: gate
description: 在每个阶段边界检查机器条件与已有人工确认是否匹配，并返回推进、退回或阻塞状态；不替人批准候选。
---

# Gate

- **模式**：`automatic`，在正式 Gate 和 Workflow 恢复时执行。
- **输入**：stage/profile、写后 digest、Validate 结果、批准记录、前置条件、规则版本。
- **输出**：`ready`、`revise` 或 `blocked`，以及缺失条件、匹配确认、gate digest。
- **拒绝**：确认缺失/过期/不匹配、写后校验失败、正式状态不一致或前置条件不满足。
- **边界**：不请求/签发确认、不生成 Artifact、不做业务接受、不调用下一 Agent；Workflow 根据结果路由。

权威细节：[`../_design/tools.md#gate`](../_design/tools.md#gate)。
