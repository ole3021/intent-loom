# Intent Loom

Intent Loom is a declaration-driven, resumable workflow runtime for turning an
Intent into governed engineering artifacts.

The implementation follows the Scheme B Stage-first modular monolith. It uses
one deployable TypeScript package while keeping architectural boundaries inside
`src/`:

- `src/kernel` owns business-neutral protocols, definition fixing, execution,
  resource loading, persistence, and Kernel tests.
- `src/extensions` adapts generic execution mechanisms such as `agent.call`.
- `src/stages` co-locates each Stage's domain, application, infrastructure,
  resources, and tests.
- `src/workflows` owns linear Workflow declarations and public contracts.
- `src/composition` is the only runtime composition root.
- `src/adapters` contains thin CLI and MCP transport adapters.

Internal `#kernel/*`, `#stages/*`, and related import aliases make these
boundaries explicit. A boundary test prevents business Stages from being
imported by Kernel modules.

## Commands

```bash
bun install
bun run check
bun run start workflows
```

Start a Specification Run:

```bash
bun run start start workflow/specification \
  --input '{"intent":"Turn a travel plan into a shareable booklet."}' \
  --key example-start
```

Run the MCP stdio adapter with `bun run mcp`.

## Runtime data

Private execution data is stored below the target project's
`.intent-loom/store/v1/` directory. A non-terminal Run keeps its projection,
Pending request, events, attempts, receipts, and an inspectable private
workspace there. On terminal completion, the workspace is removed and a
materialized `result.json` is written next to the authoritative
`projection.json`.

Published Specification outputs are separate from Kernel-private state and are
written below the target project's `intent/specification/` directory.

The complete Scheme B directory and storage contract is documented in the
sibling `intent-loom-design/PROJECT_STRUCTURE.md` file.
