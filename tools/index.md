---
name: index
description: 从已解析的正式 Artifact 构建可重建的 ID Index 与 Reference Graph，并向当前 Agent 返回受 Scope 裁剪的子图。
---

# Index

- **模式**：启动与正式写后 `automatic`；阶段 Agent 可 `requestable` 查询。
- **输入**：正式结构化节点、ID、kind、state、path、Reference、内容 digest；查询需任务种子与遍历限制。
- **输出**：内部 Index/Graph 及版本 digest；对 Agent 返回裁剪子图、深度/数量限制与裁剪标记。
- **拒绝**：无任务种子、无界遍历、越权 kind/path、图过期、重复 ID 或敏感节点未获准。
- **边界**：不推断缺失关系，不把缓存当正式状态，不暴露完整全库图。

权威细节：[`../_design/tools.md#index`](../_design/tools.md#index)。
