# Validation

Executable validation is co-located with the Scheme B module boundary it
exercises:

- `src/kernel/testing` validates definition fixing, generic multi-Stage
  execution, persistence, optimistic concurrency, and content objects.
- `src/stages/specification/tests` validates Specification policy and the full
  restartable publication workflow.
- `src/testing/module-boundaries.test.ts` prevents production imports from
  crossing the modular-monolith dependency rules.

Run every formatter check, type check, test, and production bundle with:

```bash
bun run check
```
