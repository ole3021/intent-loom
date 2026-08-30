# intent-loom

使用 **Bun Workspaces + Turborepo** 管理的 monorepo。Bun 负责依赖安装和工作区链接，Turborepo 负责任务编排和缓存。

## 环境与启动

使用 Bun **1.4.0**，版本记录在根目录 `package.json` 的 `packageManager` 中。请确保本机和 CI 使用相同版本。

```bash
bun install
bun run dev
```

`dev` 会启动各工作区声明的开发任务。当前示例以 watch 模式运行原始 Hello World，修改源码会重新执行，按 Ctrl+C 退出。

## 目录结构

```text
intent-loom/
├── apps/
│   └── playground/             # 可运行的 Bun 示例，可按需要重命名或删除
│       ├── src/index.ts
│       ├── package.json
│       └── tsconfig.json
├── packages/
│   └── typescript-config/      # 共享 TypeScript 配置：base.json / bun.json
├── package.json               # 工作区声明和统一命令入口
├── bun.lock                   # 整个仓库共用的依赖锁文件
└── turbo.json                 # 任务依赖、输入和缓存输出
```

`apps/*` 放可独立运行或部署的应用，`packages/*` 放共享库和配置。每个工作区必须有独立且名称唯一的 `package.json`。根目录仅管理仓库，不承载业务代码。

## 常用命令

以下命令均在仓库根目录执行：

| 命令 | 用途 |
| --- | --- |
| `bun run dev` | 启动所有已配置的开发任务，不缓存，持续运行 |
| `bun run build` | 先构建内部依赖，再构建应用，缓存 `dist/` |
| `bun run typecheck` | 对各工作区执行 TypeScript 检查 |
| `bun run lint` | 执行工作区的 lint 脚本（预留入口） |
| `bun run test` | 执行工作区的 test 脚本（预留入口），缓存 `coverage/` |
| `bun run build --filter=@intent-loom/playground` | 仅构建指定应用及任务所需的依赖 |
| `bun run dev --filter=@intent-loom/playground` | 仅启动指定应用 |
| `bun run build --dry=json` | 查看任务计划，不执行构建 |
| `bun run build --force` | 忽略已有缓存，重新构建 |

Turborepo 只运行各工作区 `package.json` 中实际声明的同名脚本。目前示例提供 `dev`、`build`、`typecheck`；尚未选定 lint 工具，也没有测试，因此 `lint` 和 `test` 暂时不会执行任何检查。新增测试后，在对应工作区添加 `"test": "bun test"`；根目录请使用 **`bun run test`** 进入 Turbo，直接执行 `bun test` 会绕过任务编排。

构建后可运行示例产物：

```bash
bun run build --filter=@intent-loom/playground
bun run --cwd apps/playground start
```

## 添加应用或共享包

1. 在 `apps/<应用名>` 或 `packages/<包名>` 创建目录与 `package.json`，推荐名称使用 `@intent-loom/<名称>`，默认设置 `"private": true`，需要发布时再调整。
2. 在工作区内声明实际使用的依赖及 `dev`、`build`、`typecheck`、`lint`、`test` 等脚本。不要在子包脚本中再次调用根目录 Turbo 命令。
3. 在根目录运行 `bun install`，更新统一的 `bun.lock`。不要为每个工作区创建单独的锁文件。

内部包通过依赖声明连接，避免使用跨包相对路径或 TypeScript `paths` 代替包依赖。例如应用依赖未来的 `@intent-loom/core`：

```json
{
  "dependencies": {
    "@intent-loom/core": "workspace:*"
  }
}
```

共享库还需配置 `exports`，明确公开入口；如导出 `dist/` 产物，必须提供生成这些产物的 `build` 脚本。根配置中的 `^build` 会让这些依赖先构建。

复用 TypeScript 配置时，在子包的 `devDependencies` 中声明 `"@intent-loom/typescript-config": "workspace:*"` 和 `typescript`。Bun 应用还需声明 `@types/bun`，再创建：

```json
{
  "extends": "@intent-loom/typescript-config/bun.json",
  "include": ["src/**/*.ts", "tests/**/*.ts"],
  "exclude": ["node_modules", "dist", "coverage"]
}
```

通用项目可继承 `base.json`，再按实际运行环境添加 `lib`、`types`、`jsx` 等设置。共享配置默认 `noEmit`，仅用于类型检查；需要用 TypeScript 编译产物的库应另建构建配置，设置输出路径并调整 `noEmit`、`allowImportingTsExtensions` 等选项。

## 缓存与环境变量

- 构建默认缓存 `dist/**`。引入 Next.js 或其他输出目录后，应在应用自己的 `turbo.json` 中使用 `"extends": ["//"]`，按实际产物覆盖 `build.outputs`。
- 根目录和工作区内的 `.env`、`.env.*` 已纳入构建与测试缓存输入，避免修改环境文件后误用旧缓存；本地环境文件被 Git 忽略，可提交不含密钥的 `.env.example`。
- 环境文件参与缓存计算，不代表 Turbo 会自动加载它们。文件加载由应用或框架负责。对从 shell/CI 注入、影响任务结果的变量，在任务的 `env`（或全局 `globalEnv`）中显式声明，让 Turbo 传递变量并计入缓存。例如 `"env": ["API_BASE_URL"]`。不要为了传递变量而关闭默认的严格环境模式。
- 共享 TypeScript 配置变化会使任务缓存失效。远程缓存未绑定账号，当前无需登录即可使用本地缓存。
- `dev` 的 `^build` 只负责启动前构建依赖。未来若依赖导出编译产物，开发时还需配置该库的 watch 流程，才能持续更新产物。

## CI 基础命令

CI 安装与本地一致的 Bun 版本后执行：

```bash
bun install --frozen-lockfile
bun run typecheck
bun run build
```

接入实际 lint 工具和测试后，再添加 `bun run lint` 与 `bun run test`。

参考：[Bun Workspaces](https://bun.com/docs/pm/workspaces)、[Turborepo 任务配置](https://turborepo.dev/docs/crafting-your-repository/configuring-tasks)、[Turborepo 配置参考](https://turborepo.dev/docs/reference/configuration)。
