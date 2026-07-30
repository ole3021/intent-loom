---
name: domain-discovery
description: Discover product-domain language, business rules, business events, and boundary hints from grounded Specification inputs. Use when filling or reviewing INT business discovery without designing a DDD domain model, architecture, or technical solution.
---

# Domain Discovery

## Execution boundary

- **Expected input:** The grounded Specification context and unresolved questions
  handed off by `input-grounding`.
- **Output/handoff:** Evidence-supported terms, business Rules, business events,
  boundary hints, and unresolved meanings for `scope-decomposition`.
- **Clarify or stop:** Stop rather than classify an item when its meaning, source,
  or business significance is missing or contradictory.

Consume the grounded Stage Context Pack. Extract only evidence-supported:

- terms with meanings in the user's product language;
- business rules that constrain observable behavior;
- business events meaningful to users or external actors;
- boundary hints that may inform later Solution work.

Separate confirmed facts from interpretations. Put unresolved meanings, conflicts, and
missing thresholds into pending questions; do not convert inference into a decision.

Use discovery to populate INT business discovery and to inform later scope work.
Preserve traceability to the source Artifact or supplied material.

Do not define Entity, Aggregate, Repository, Domain Service, Bounded Context, service,
database, API, message broker, component, or deployment topology. Boundary hints are
evidence for future Solution design, not a DDD domain model or technical contract.
