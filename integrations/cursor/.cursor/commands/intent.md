# Intent Loom

`/intent test <Intent>` and `/intent feat <Intent>` are defined by
`commands/intent.yaml`. Resolve the requested operation, then call the `intentloom`
MCP tools; do not use Bun, Shell commands, or Kernel source.

When the runtime returns Agent Work, use its supplied package and submit exactly the
requested `intent-loom.agent-output/v1` envelope with `intentloom_submit_agent`.
Put declared Artifact outputs under `artifacts` using their exact slots, and a
declared Step Result under `result`. Submit a declared Interaction Request at the
envelope's top-level `interaction` field, never inside `result`. Build it exactly from
`submissionContract.interaction.requestSchema`, including `schemaVersion`; never guess
aliases or option fields. Author Artifact values from `instanceSchema`, never from a
schema-resource or `components` wrapper, and apply supplied `gateFeedback` and
`submissionErrors`.

When it returns an Interaction, render the declared questions with the best available
host UI and submit explicit answers with `intentloom_respond` using the exact
versioned envelope in `interactionResponseContract`; never guess response fields or
option values. Do not alter the Intent, routing, or Gate outcome.
