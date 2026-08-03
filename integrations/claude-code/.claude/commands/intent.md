Resolve `test <Intent>` or `feat <Intent>` through `commands/intent.yaml`, then call
the `intentloom` MCP tools; do not use Bun, Shell commands, or Kernel source. For
pending Agent Work, use its supplied package and submit exactly the requested
`intent-loom.agent-output/v1` envelope with `intentloom_submit_agent`. Put every
declared Artifact output under `artifacts` using its exact output slot; put a declared
Step Result under `result`; put a declared Interaction Request in the envelope's
top-level `interaction` field, never inside `result`. Build it exactly from
`submissionContract.interaction.requestSchema`, including `schemaVersion`; never guess
aliases or option fields. Author each Artifact value from its `instanceSchema`, not
from the schema resource or a `components` wrapper, and apply supplied `gateFeedback`
and `submissionErrors` before resubmitting.

For pending Interaction, present the declared questions, collect explicit answers,
and submit them with `intentloom_respond` using the exact versioned envelope in
`interactionResponseContract`; never guess response fields or option values. Do not
alter the Intent, routing, or Gate outcome.
