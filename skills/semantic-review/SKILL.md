---
name: semantic-review
description: Review Specification meaning for ambiguity, contradiction, duplication, missing scope, weak applicability, and unverifiable requirements, then formulate user clarification questions. Use before deterministic Gate validation or when a Candidate is structurally valid but semantically uncertain.
---

# Semantic Review

## Execution boundary

- **Expected input:** The exact IntentInput, grounded Candidate and digest,
  persisted confirmations, and complete criterion checks handed off by
  `criterion-alignment-review`.
- **Output/handoff:** One independent Specification Review submission with semantic
  and grounding findings plus the smallest necessary clarification questions.
- **Clarify or stop:** Stop before Gate validation when ambiguity, contradiction, or
  missing user confirmation would require inventing product meaning.

Do not edit or self-certify the Candidate. Review it independently for:

- ambiguous or invented facts;
- contradictory objectives, constraints, decisions, Rules, or criteria;
- duplicated or fragmented FEA/CTX scope;
- missing scope, out-of-scope, applicability, or Rule strength;
- vague, implementation-coupled, or unverifiable requirements;
- criterion-alignment findings that remain non-aligned;
- derived or unresolved meaning without a confirmation bound to the affected Rule,
  Requirement, or Decision.

Form the smallest set of user questions whose answers would materially change the
Candidate. Make each question explain the affected Artifact or decision. Keep
unanswered matters in open questions; never guess.

Emit a Specification Review submission for `write_specification_review`. Use
`clarification-required` while any blocking question or non-aligned criterion remains
and `clear` only when all criterion checks are aligned and semantic and grounding
issue lists are empty. For near-duplicate content, explicitly ask whether to merge it
or preserve distinct meaning. Use `record_clarification` to persist only the user's
actual response with a readable summary, original question, raw answer, affectedRefs,
and issueId. A confirmation must be bound to a Rule, Requirement, or Decision. Do not
use confirmation for meaning already explicit in IntentInput; use sourceRefs.

Honor the Candidate's reviewProfile. `standard` requires one independent review pass;
`high-assurance` requires two distinct review contexts and an aggregate that retains
the union of all pass findings.

After Candidate validation, retain only confirmations still referenced by grounded
content that affects the formal Specification. Attachment collection and general
source retrieval remain unavailable.

Do not repeat deterministic checks for schema, IDs, refs, cardinality, absence
reasons, source binding, digest, or status. Leave those checks and GateResult to
Kernel-controlled Governance. Never override a failed Gate or declare Approval,
Apply, or Stage completion.
