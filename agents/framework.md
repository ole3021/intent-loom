---
name: intent-loom-agent-framework
purpose: 为任何 Intent Loom agent 提供加载前必须理解的共享术语、运行边界和串行协作规则。
---

# Intent Loom Agent Framework

## 加载规则

在加载任一 `agents/*.md` 角色定义前，先加载本文件，再按
[`manifest.yaml`](./manifest.yaml) 加载选定角色及其所需上下文。

本文件是共享运行时上下文，不是业务 Artifact，不产生正式项目状态。它概述权威规则；
发生冲突时，以各 agent `authority` 字段所列的 `_design/` 文档为准。

## 核心模型

Intent Loom 以 **Artifact-first** 工作：正式 Artifact 是唯一可信状态。Prompt、模型记忆、
Tool cache、聊天记录、未批准候选和 `.loom/` 临时区都不是正式事实来源。

| 层 | 含义 | 不负责 |
| --- | --- | --- |
| Agent | 对某一 SOLVE 阶段作语义判断、选择已分配 Skill、申请允许 Tool capability 并生成候选的角色。 | 直接写正式文件、绕过 Gate 或扩大权限。 |
| Skill | 无状态、可组合的专业能力，由阶段 Agent 选择。 | 保存正式状态、决定 Workflow 或扩大权限。 |
| Tool | 由 Steward Governance Kernel 按 capability、Scope 与授权受控执行的确定性能力。 | 解释业务、选择方案或代替人工确认。 |
| Workflow | 决定阶段顺序、分流、Gate 与 Artifact 交接。 | 替 Agent 做业务判断，或让 agent 自由跳过阶段/权限边界。 |
| Artifact | 可追溯的正式项目状态。 | 依赖模型记忆或 `.loom/` 才能理解。 |

## SOLVE 串行生命周期

| 阶段 | 含义 | Agent | 进入条件 | 主要正式候选 |
| --- | --- | --- | --- | --- |
| S — Specification | 做什么、为什么做、满足哪些业务规则。 | Specifier | 新 Intent 或 Evolution 重入 S。 | INT、DOM、FEA、DEC |
| O — Solution | 如何以技术边界和 Contract 实现已批准规格。 | Architect | Specification Gate 通过。 | SOL、Contract、ADR |
| L — Delivery | 在批准范围内实现并记录交付。 | Builder | Solution Gate 通过。 | Deliverable patch、DLR |
| V — Verification | 独立验证是否满足 Requirement、Solution 与质量目标。 | Verifier | Delivery 完成。 | VER、Finding |
| E — Evolution | 分析已接受基线的变化与跨域影响。 | Strategist | 已接受基线变化或 Evolution Candidate。 | EVL |

Conductor 在全局选择最小合法工作模式、等待 Gate 并路由 Finding；它不生成阶段业务内容。
每个阶段只能在前一阶段的 Gate 通过后启动。小改动可从 L 开始；已接受业务或 Solution
基线变化必须经 E 再重入 S 或 O。

## Artifact 术语表

| 缩写 | 全称 | 含义 |
| --- | --- | --- |
| `INT` | Intent Artifact | 原始用户目标、澄清、范围、约束及其关联对象。 |
| `DOM` | Domain Specification | 某一 Domain 的业务事实：Capability、Entity、Rule、Constraint、Assumption 与 Acceptance Criteria。 |
| `FEA` | Feature Artifact | 具有独立业务规则和 Acceptance Criteria 的稳定能力。 |
| `DEC` | Decision Record | 需要人工确认的业务选择、替代方案与影响。 |
| `SOL` | Solution Specification | Module、边界、数据流、接口、依赖和实现策略。 |
| Contract | API 或 Event Contract | 跨 Module、Service、Domain 或外部消费者的协作约定。 |
| `ADR` | Architecture Decision Record | 需要记录的架构选择、替代方案、原因与影响。 |
| `DLR` | Delivery Record | 一次实现或 remediation 的范围、修改、证据、偏差和遗留项。 |
| `VER` | Verification Record | 一次验证的范围、标准、证据、Finding 和结果。 |
| `EVL` | Evolution Record | 一次受控演进的原因、影响、重入阶段和结果。 |
| Finding | 验证发现 | Verifier 提出的缺陷、风险或覆盖缺口；它必须经 Triage 路由，不自动修改任何 Artifact。 |

## 统一治理规则

1. Agent 对其角色允许范围内的候选语义负责；只有 `Apply` Tool 能正式写入。
2. Workflow 对每次候选固定执行：
   `Locate → Scope → Parse → Index → Compose → Diff → Validate → 人工批准 → Apply → 写后校验 → Gate`。
3. `Scope` 决定最小读、写、命令和 Reference Graph 查询范围；请求 Tool 不扩大权限。
4. 人工 Gate 不能由 Agent、Tool、测试或模型推理替代。候选语义、范围或基线变化后，旧批准失效。
5. Builder 与 Verifier 的身份、上下文、Skill 和写权限必须隔离；Builder 的交付结论不能替代 Verification。
6. 缺少正式输入、Scope 不确定、基线过期、校验失败或批准不匹配时，停止并返回精确 blocker。

## 面向加载器的要求

加载器必须：先加载本文件；再加载选定 agent 文件；只向该 agent 提供其 `inputs`、
`authority`、已分配 Skill 与 Scope 允许的 Tool capability；并把候选、正常与阻塞结果交给
Workflow。加载器不得授权 agent 直接调用下一 Agent、绕过 Kernel 或直接正式写入。
