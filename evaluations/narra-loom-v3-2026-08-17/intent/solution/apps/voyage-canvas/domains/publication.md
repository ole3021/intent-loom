# Solution Spec：app-domain:voyage-canvas:publication

> 当前设计事实由 Published Solution Artifacts 的最新 resulting 快照生成。

- Spec ref：`app-domain:voyage-canvas:publication`
- 当前 revision：`1`

## CMP-PUBLICATION-SERVICE-001@1

- 类型：`component`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "规范化并验证文档与 Renderer，计算语义摘要，创建或重放发布物，校验删除凭证摘要。",
  "dependencies": [
    "PublicationStore",
    "SecureTokens",
    "DocumentDigest",
    "CMP-TRAVEL-CODEC-001",
    "CMP-RENDERER-CATALOG-001"
  ],
  "constraints": [
    "先查幂等回执再分配身份",
    "发布后协议与 Renderer 快照不可变",
    "不存原始删除凭证"
  ]
}
```

## COV-PUBLICATION-001@1

- 类型：`requirement_coverage`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "specification_refs": [
    "publication#REQ-PUBLISH-IMMUTABLE-001@1",
    "publication#REQ-PUBLISH-DELETE-001@1",
    "publication#REQ-MACHINE-PUBLISH-001@1"
  ],
  "realized_by": [
    "CMP-PUBLICATION-SERVICE-001",
    "CTR-PUBLICATION-STORE-001",
    "CTR-MACHINE-API-001"
  ],
  "verification": [
    "幂等响应丢失重放",
    "冲突键拒绝",
    "错误凭证拒绝",
    "机器回执门禁"
  ]
}
```

## CST-PUBLICATION-SECURITY-001@1

- 类型：`constraint`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "rules": [
    "删除 token 使用安全随机源且只持久化摘要",
    "错误响应不回显载荷或秘密",
    "输入字节和发布尝试有上限",
    "高成本入口支持独立 GuardPort"
  ],
  "applies_to": [
    "CMP-PUBLICATION-SERVICE-001",
    "CTR-MACHINE-API-001"
  ]
}
```

## CTR-PUBLICATION-STORE-001@1

- 类型：`contract`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "purpose": "原子注册发布尝试、创建不可变记录、按 slug/幂等键读取并按凭证摘要删除。",
  "consistency": "同一幂等键唯一；创建与回读一致；删除原子化",
  "local_adapter": "进程内 Map；生产可替换为边缘事务存储"
}
```

## DOM-PUBLICATION-001@1

- 类型：`app_domain_solution_spec`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "specification_domain_ref": "publication",
  "role": "owner",
  "responsibility": "拥有不可变 Publication、幂等请求身份、删除授权和公开读取事实。",
  "owned_state": [
    "Publication",
    "idempotency receipt"
  ],
  "write_boundary": "一次确认会话最多提交一个语义匹配的发布物"
}
```
