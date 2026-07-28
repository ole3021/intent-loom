---
name: locate
description: 由 Workflow 在启动时确定性定位 workspace、正式 Artifact 区、Deliverable 区与临时区；不读取未授权正文。
---

# Locate

- **模式**：`automatic`；Conductor 可申请目标存在性和区域类型摘要。
- **输入**：规范化起始路径、workspace 标识、请求目标、允许根目录。
- **输出**：规范化路径、区域类型、边界诊断、路径 digest。
- **拒绝**：越出 workspace、符号链接逃逸、根目录歧义、区域未知或目标未授权。
- **边界**：不枚举全库、不创建目录、不决定工作模式或读写权限。

权威细节：[`../_design/tools.md#locate`](../_design/tools.md#locate)。
