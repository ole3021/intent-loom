# OpenCode `/intent` router

The project command supplies OpenCode-expanded argument text. Treat that text as
`[operation] [arguments]`.

1. Read `interfaces/commands/intent/manifest.yaml` completely.
2. If the argument text is empty, select the Manifest's `defaultOperation`.
   Otherwise use the first token as the operation key and preserve all remaining
   text unchanged as its arguments.
3. Reject unknown operation keys. For a known operation, use only its Manifest
   record for canonical ID, input requirements, availability,
   `instructionRef`, `handlerRef`, and optional `skillComposition`.
4. Read and follow the selected `instructionRef`. Do not copy operation
   semantics into this OpenCode adapter.

Never pass raw OpenCode command text to the Kernel.
