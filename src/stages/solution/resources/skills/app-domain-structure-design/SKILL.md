---
name: app-domain-structure-design
description: "把已确认 Specification 覆盖映射为 App 边界、Domain owner 与 App-Domain Role 结构候选；在 Structure 时使用。"
---

# 设计 App-Domain 结构

## 目的与边界

在不改变上游业务 Domain 的前提下，决定哪个 App 承接何种 Domain 实现责任，以及系统由哪些独立交付、装配或运行边界组成。它不设计组件细节、目录、具体协议或代码。

## 所需输入与可信来源

使用固定 Solution Handoff、当前 Solution Specs、用户明确的技术目标与约束，以及当前系统已经确认的设计事实。

## 方法

1. 对每个受影响 Domain 识别一个且仅一个 `owner` App，明确权威业务规则、状态变化与写入责任。
2. 为其他需要承接该 Domain 的 App 指定 `client`、`projection` 或 `interaction` Role；不得复制 owner 规则。
3. 按独立交付、装配或运行责任形成 App 边界，不以目录、团队或存储方便性替代责任边界。
4. 标记每个 Requirement、Business Object、AC 与 XD 如何进入一个或多个 App-Domain 切片。
5. 对照现有 Landscape，说明新增、调整、退役或不受影响的 App-Domain 结构。

## 质量规则与输出

每个 active Domain 必须恰好一个 owner；任何不确定的技术边界形成最小 Clarification。返回 `structure_candidate_ready`、`technical_clarification_needed`、`context_stale` 或 `cannot_proceed`。

## 资源

- 包规范：[Skill Package Standard](../../../../SKILLS.md)。
- 正式对象结构：[Solution Templates](../../templates/README.md)。
