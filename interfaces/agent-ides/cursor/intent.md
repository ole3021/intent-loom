# Cursor `/intent` router

Interpret the text appended to the current `/intent` invocation as
`[operation] [arguments]`. Cursor does not provide a documented argument
interpolation variable, so do not look for `$ARGUMENTS`.

1. Read `interfaces/commands/intent/manifest.yaml` completely.
2. If no operation was appended, select the Manifest's `defaultOperation`.
   Otherwise use the first token as the operation key and preserve all remaining
   text unchanged as its arguments.
3. Reject unknown operation keys. For a known operation, use only its Manifest
   record for canonical ID, input requirements, availability,
   `instructionRef`, `handlerRef`, and optional `skillComposition`.
4. Read and follow the selected `instructionRef`. Do not copy operation
   semantics into this Cursor adapter.

Never interpret a colon form as canonical command syntax. Never pass raw host
command text to the Kernel.
