---
name: input-grounding
description: Ground Specification work in the original user request, supplied references or attachments, and explicit user confirmations while separating Agent inference. Use when assembling a minimal Stage Context Pack, checking source fidelity, or deciding whether narrowly scoped additional context is required.
---

# Input Grounding

## Execution boundary

- **Expected input:** One prepared Specification execution with its `IntentInput`
  and only the user-supplied materials available to that execution.
- **Output/handoff:** A source-faithful context summary plus unresolved questions
  for `domain-discovery`.
- **Clarify or stop:** Stop when the original request is missing, supplied sources
  conflict, or a required fact cannot be distinguished from Agent inference.

Preserve `IntentInput` exactly. Distinguish:

- original user facts and supplied materials;
- constraints, preferences, context, or decisions explicitly confirmed by the user;
- Agent interpretation or inference, which must never be presented as confirmed input.

Create readable Grounding Ledger evidence with stable `sourceRefs` for meaning already
explicit in IntentInput. Represent derived and unresolved interpretations separately.
A `confirmationRef` is only an audit credential that authorizes the Agent to apply a
specific interpretation to named Rules, Requirements, or Decisions. Never use one as
requirement content or as a substitute for readable evidence, question, raw answer,
affectedRefs, and issueId.

Build the smallest sufficient Stage Context Pack in this order:

1. Current Stage input Artifacts.
2. Only CTX applicable to the current Feature, product, or question.
3. Bound Workflow, Stage, Agent, Gate, and transitive Artifact definitions.
4. Confirmed decisions and pending questions.
5. Only sources needed on demand for a specific unresolved question.

Record stable refs, provenance, and available digests. Exclude unrelated Artifacts,
source files, chat history, and inferred facts. Do not preload the full project or
construct a shared giant prompt.

Read `tools/manifest.yaml` before relying on a Tool. For a prepared Specification
execution, use `get_stage_context` for the bounded Stage inputs and pinned
definitions that actually exist. Its collaboration section includes persisted
pending questions and confirmed decisions. Use only those explicit confirmations;
never infer an answer. On-demand project or user source retrieval remains unavailable,
so use only supplied material and never claim arbitrary filesystem retrieval.

Pass a grounded context summary and unresolved questions to the next Skill without
altering the source Artifact. Do not create technical solutions, code, or runtime
metadata.
