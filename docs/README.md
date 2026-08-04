# Intent Loom 文档

本文档集分为两层：

* `reference/` 说明当前代码、命令和目录组织这一类可核验的事实；
* `architecture/` 说明稳定的设计原则、职责边界和演进方向。

架构文档不替代 Workflow/Stage YAML 声明、Stage 所有的可执行 schema 或运行时状态；涉及具体字段、
文件位置和行为时，应以当前实现及参考文档为准。

## 架构

* [架构总览](./architecture/overview.md)
* [Workflow 与 Stage](./architecture/workflow.md)
* [Specification 阶段](./architecture/specification.md)
* [Gate](./architecture/gate.md)
* [Kernel 运行时](./architecture/kernel.md)
* [IDE 集成](./architecture/integration.md)

## 生命周期中的阶段

* [Specification](./architecture/specification.md)
* [Solution（预留）](./architecture/solution.md)
* [Implementation（预留）](./architecture/implementation.md)
* [Verification（预留）](./architecture/verification.md)
* [Evolution（预留）](./architecture/evolution.md)

## 当前实现参考

* [项目结构](./reference/structure.md)
* [Command、MCP Bridge 与宿主接口](./reference/commands.md)
