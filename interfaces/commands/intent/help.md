# Intent Loom 帮助

Intent Loom 是一个将用户意图转换为可审查 Candidate 工件，并由 Gate
验证这些工件的框架。它为具备 Agent 能力的开发 IDE 提供统一的意图入口，让用户先表达
目标，再由明确的命令语义引导后续工作。

生成帮助响应时，必须先读取同目录的 `manifest.yaml`，并以其中的 namespace、
`canonicalGrammar`、operation ID、input 和 availability 为唯一权威。用简洁中文：

1. 显示 Manifest 声明的规范命令语法，并说明缺省 Operation 的映射；
2. 按 Manifest 的 Operation 顺序列出用户目标、调用形式、规范 ID 和当前可用性；
3. 从各 Operation 的 `instructionRef` 获取目标与行为摘要；
4. 明确帮助仅用于说明和导航，不启动 Workflow；
5. 不向用户展示内部 Handler、Bun 或终端命令。
