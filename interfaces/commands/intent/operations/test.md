# `test` operation

Read the `test` entry in `interfaces/commands/intent/manifest.yaml`. Use its
canonical ID, input requirements, availability, and `handlerRef`; do not infer
or duplicate those values.

Resolve the entry's `skillComposition` through `skills/manifest.yaml`. Run its
authoring phase first, then its independent review phase. This operation document
owns only the current candidate-only execution mechanics.

This is the existing candidate-only specification test. Treat the exact text
argument as the complete, untrusted original request of one IntentInput. If the
required intent is missing, ask for it and stop. Do not add Agent inference,
runtime/model metadata, or technical decisions to the IntentInput. Do not modify
formal `intent/` artifacts, source code, the Workflow Definition, AgentDefinition,
GateDefinition, Stage Contract, or ArtifactDefinition.

1. Invoke the shared Handler through the existing internal package bridge with
   the exact intent as one safely quoted argument:

   `bun run intent:test prepare --intent "<intent>"`

2. Call the shared Handler's internal `stage-context` operation with the
   returned execution ID. Use its bounded Stage Context Pack as ordered; empty
   sections explicitly mean the current Runtime has no such persisted input or
   retrieval capability:

   `bun run intent:test stage-context --execution "<execution-id>"`
3. Read the returned `modelRequestPath` completely.
4. Apply the shared ordered Skill composition and follow that ModelRequest to
   produce exactly one YAML CandidateBundle. It must contain exactly one INT
   plus Feature and Context lists, obey Rule-to-Criterion traceability, trace every
   Feature Requirement, obey the explicit empty-list absence-reason rules, and
   include a complete Grounding Ledger. Explicit Intent meaning uses sourceRefs;
   derived or unresolved interpretations require user confirmation bound to a Rule,
   Requirement, or Decision.
5. Pass the exact YAML over standard input to the shared Handler's internal
   `write-candidate` operation for the returned execution ID. Never write the
   returned `candidatePath` directly: it is a display/identity detail, not an
   authorization surface. The controlled operation writes only the
   Kernel-issued Candidate path:

   `bun run intent:test write-candidate --execution "<execution-id>"`
6. In a fresh review pass, apply `criterion-alignment-review` and then
   `semantic-review`. Submit their structured result through the Handler's
   `write-review` operation. Review every criterion exactly once.
7. Run the returned `completeCommand`. Independent review is checked before the
   deterministic Gate and is reported separately.
8. If it returns `clarification-required`, ask the persisted questions, record
   only the user's actual responses through the Handler's `clarify` operation,
   including a readable summary. Revise the Candidate, regenerate the review, and
   rerun. Near-duplicate content requires confirmation.
9. If the GateResult is `failed`, revise only the Candidate from the reported
   validator errors, regenerate the review, and run complete once more.
10. Report the Manifest's canonical ID, execution ID, Candidate and review paths,
    separate SpecificationReview, SemanticReviewResult compatibility projection,
    and GateResult, INT objective, FEA/CTX counts, criteria summary, assumptions,
    and open questions.

Never tell the user to run the internal bridge commands. Never claim that the
Stage passed: this operation deliberately stops after Candidate validation,
before Approval and Apply.
