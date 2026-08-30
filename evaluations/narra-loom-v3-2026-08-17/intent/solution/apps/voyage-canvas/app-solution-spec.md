# Solution Spec：app:voyage-canvas

> 当前设计事实由 Published Solution Artifacts 的最新 resulting 快照生成。

- Spec ref：`app:voyage-canvas`
- 当前 revision：`1`

## APP-VOYAGE-CANVAS-001@1

- 类型：`app`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "组合创作、预览、发布、本地化和机器接口并保持 Domain 规则独立。",
  "runtime_boundary": "单个 TypeScript 进程或边缘请求处理单元",
  "app_domains": [
    "travel-content",
    "publication",
    "localization"
  ]
}
```

## CMP-APP-FACADE-001@1

- 类型：`component`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "responsibility": "向 UI、HTTP 或机器 Adapter 暴露稳定应用用例。",
  "dependencies": [
    "travel-content services",
    "publication services",
    "localization services"
  ],
  "constraints": [
    "不接收未经边界解析的任意对象",
    "不保存请求级全局状态"
  ]
}
```

## CTR-MACHINE-API-001@1

- 类型：`contract`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "purpose": "提供协议发现和确认后幂等发布两个机器操作。",
  "operations": [
    "get_protocol",
    "publish_artifact"
  ],
  "error_semantics": "返回稳定代码且不回显秘密或原始不可信载荷",
  "authorization_semantics": "确认是调用前提，完整持久化回执才是发布成功"
}
```

## DEC-HEXAGONAL-001@1

- 类型：`decision`
- 状态：`active`
- Artifact：`ART-20260816-001`

```json
{
  "decision": "采用函数式 Domain 内核、Application 用例和显式 Ports/Adapters。",
  "alternatives": [
    "框架模型贯穿业务层",
    "直接在 HTTP handler 中实现"
  ],
  "rationale": "同一语义可用内存 Adapter 独立测试，并可替换为边缘服务。",
  "tradeoffs": [
    "增加接口与装配代码",
    "换取确定性和平台隔离"
  ]
}
```
