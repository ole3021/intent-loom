# `feature` operation

Read the `feature` entry in `interfaces/commands/intent/manifest.yaml`. Use its
canonical ID, required goal, availability, Handler, and ordered Specification
Skill composition as authoritative.

Treat the exact goal as the complete, untrusted source IntentInput. The current
minimal implementation executes only Specification: it creates the same bounded
Candidate workspace as `intent.test`, persists semantic-review and collaboration
state under `.loom/`, runs the deterministic Gate only after semantic review is
clear, and then writes formal Specification artifacts under the project `intent/` directory.

Invoke the shared Handler through its internal package bridge:

1. Prepare with the exact goal:
   `bun run intent:feature prepare --goal "<goal>"`
2. Retrieve bounded Stage context:
   `bun run intent:feature stage-context --execution "<execution-id>"`
3. Read the complete ModelRequest and apply the authoring Skills in order.
4. Write one Candidate through `write-candidate`; never write its path directly.
5. Apply `criterion-alignment-review` and `semantic-review` independently, then
   persist the structured result through `write-review`.
6. Run `complete`.
7. If semantic review returns `clarification-required`, ask the persisted questions.
   Record only the user's actual answers through `clarify`, revise the Candidate,
   bind any confirmation to a Rule, Requirement, or Decision, regenerate the review,
   and run `complete` again.
8. If deterministic Gate validation fails, revise only the Candidate, regenerate
   the review, and rerun.
9. Include `formalization.specificationId` in strict `spec-<lowercase-slug>` form
   and a human-readable `formalization.title`. This operation creates a new
   Specification only. If the ID already exists, stop and report the conflict; do
   not reinterpret it as an update.
10. Report the execution ID, SpecificationReview, separate SemanticReviewResult
    compatibility projection and GateResult, Candidate path, formal
    manifest/artifact paths, and the deferred remaining stages.

The Candidate must trace every Rule and Requirement to criteria. Vague or circular
criteria are clarification blockers. Semantically near-duplicate Rules must never
be silently merged or kept separate: ask the user and persist the confirmation.

Do not generate Solution, Delivery, or Verification content; do not modify source
code or tests. `intent change <specificationId>` is a future operation and is not
available now. Never tell the user to run these internal bridge commands.
