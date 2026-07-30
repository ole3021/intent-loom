---
name: scope-decomposition
description: Decompose grounded product intent into one coherent INT, zero or more user-deliverable FEA, and zero or more cross-feature CTX with stable scope, applicability, and Rules. Use when shaping or reviewing Specification Candidate structure and empty-set reasons.
---

# Scope Decomposition

## Execution boundary

- **Expected input:** One grounded IntentInput plus the evidence-supported business
  discovery handed off by `domain-discovery`.
- **Output/handoff:** Exactly one coherent INT and explicit FEA/CTX lists, including
  valid absence reasons when either list is empty, for `verification-design`.
- **Clarify or stop:** Stop when a proposed capability or Context cannot be scoped,
  traced to the INT, or separated from a technical solution without guessing.

Produce exactly one INT for one IntentInput. Keep objective, expected outcome, value,
stakeholders, constraints, confirmed assumptions, decisions, and open questions
coherent.

Derive:

- FEA only for cohesive user- or external-system-deliverable capabilities;
- CTX only for cohesive conditions or directions that constrain Features or product;
- local Rules under the relevant FEA;
- cross-feature Rules and `must`, `should`, or `preference` strength under CTX.

Give every FEA and CTX the INT ref. Set CTX `appliesTo` to `product` alone or to existing
FEA refs. Keep scope and out-of-scope implementation-independent. Split items when
goal, applicability, rationale, or review/change boundary differs.

Give every FEA and CTX a concise `scopeRationale` that explains its cohesion and
boundary without adding product meaning.

When two FEA, CTX, Requirement, or Rule entries have near-duplicate meaning, do not
silently merge them or assume they are intentionally separate. Hand off a focused
clarification question. Keep them separate only when the user confirms that decision.

Allow empty `features` or `contexts` only with the corresponding non-empty,
human-readable absence reason. Omit that reason when the list is non-empty.

Do not create sub-Intents, technical modules, quality attributes as Features, or
separate NFR/ARC/EXP Artifact types.
