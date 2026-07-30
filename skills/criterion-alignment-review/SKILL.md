---
name: criterion-alignment-review
description: Independently judge whether each Specification acceptance or verification criterion actually proves its linked Requirement or Rule without importing new product meaning. Use after Candidate authoring, before semantic-review and deterministic Gate validation, or when criterion traceability looks structurally valid but may be semantically wrong.
---

# Criterion Alignment Review

## Execution boundary

- **Expected input:** The exact IntentInput, current Candidate and digest, its
  Grounding Ledger, and only persisted user confirmations referenced by that
  Candidate.
- **Output/handoff:** One check for every Acceptance Criterion and Context
  Verification Criterion, ready for the overall `semantic-review`.
- **Clarify or stop:** Mark the affected check non-aligned and formulate a focused
  question when proof depends on an unstated threshold, policy, interpretation, or
  unconfirmed derived meaning.

Review in a context separate from Candidate authoring. Do not edit the Candidate and
do not treat its declared refs as evidence that the mapping is correct.

For `standard`, perform one independent pass. For `high-assurance`, perform two passes
in distinct fresh contexts without sharing conclusions, then preserve the union of
their finding IDs in the review submission. Never label two continuations of the same
context as independent passes.

For every criterion:

1. Read the criterion's observable condition and outcome.
2. Read every linked Requirement or Rule in `verifies` and
   `verifiesRequirements`.
3. Trace those statements to Grounding Ledger evidence or a confirmation audit
   credential bound to the same affected refs.
4. Judge whether satisfying the criterion would directly prove every linked
   statement.
5. Emit one verdict: `aligned`, `partial`, `misaligned`, `unverifiable`, or
   `introduces-unconfirmed-meaning`.
6. Give a concise rationale and the relevant evidence refs.

Reject reference padding, circular outcomes, unrelated proof, implementation-coupled
criteria, invented thresholds or policy, and criteria that prove only part of a
multi-ref mapping. A confirmationRef authorizes a specific interpretation; it is
never requirement content and never substitutes for readable evidence, question,
answer, rationale, or affected refs.

Cover each criterion exactly once. Do not run tests, choose implementation details,
perform deterministic schema checks, or declare the Gate passed.
