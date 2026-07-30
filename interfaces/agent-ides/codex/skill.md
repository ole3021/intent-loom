# Codex `$intent` router

Use Codex's native repository Skill invocation surface. Treat text following
`$intent` as `[operation] [arguments]`; do not register or simulate a slash
command.

1. Read `interfaces/commands/intent/manifest.yaml` completely.
2. `$intent` with no following operation selects the Manifest's
   `defaultOperation`. `$intent test <intent>` selects the `test` operation and
   preserves the remaining text as its argument. `$intent feature <goal>`
   selects the `feature` operation and preserves the remaining text as its
   argument.
3. Reject unknown operation keys. For a known operation, use only its Manifest
   record for canonical ID, input requirements, availability,
   `instructionRef`, `handlerRef`, and optional `skillComposition`.
4. Read and follow the selected `instructionRef`. The shared instruction
   determines whether to use a Handler or return an instruction-only response.

Do not duplicate operation semantics, create a Codex-specific test Handler, or
pass raw Skill invocation text to the Kernel.
