---
name: intent
description: Start the Intent Loom feature-specification flow.
---

Resolve `test <Intent>` or `feat <Intent>` through `commands/intent.yaml`, then call
the `intentloom` MCP tools; do not use Bun, Shell commands, or Kernel source. For
pending Agent Work, use its supplied package and submit exactly the requested
`intent-loom.agent-output/v1` envelope with `intentloom_submit_agent`. Put declared
Artifact outputs under `artifacts` using their exact slots, and a declared Step Result
under `result`. Submit a declared Interaction Request at the envelope's top-level
`interaction` field, never inside `result`. Build it exactly from
`submissionContract.interaction.requestSchema`, including `schemaVersion`; never guess
aliases or option fields. Author Artifact values from each slot's `instanceSchema`;
never copy the Artifact schema resource or its `components` wrapper into the value.
Apply supplied `gateFeedback` and `submissionErrors` before resubmitting.

For pending Interaction, present the declared questions, collect explicit answers,
and submit them with `intentloom_respond` using the exact versioned envelope in
`interactionResponseContract`; never guess response fields or option values. Do not
alter the Intent, routing, or Gate outcome.
