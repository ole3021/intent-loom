---
name: verification-design
description: Design implementation-independent Feature Acceptance Criteria and Context Verification Criteria that trace to Rules. Use for BDD-style scenarios, measurable targets, reviews, experience checks, contracts, coverage gaps, or criteria quality in a Specification Candidate.
---

# Verification Design

## Execution boundary

- **Expected input:** The INT/FEA/CTX structure and Rules handed off by
  `scope-decomposition`.
- **Output/handoff:** Implementation-independent criteria that cover every FEA and
  CTX Rule, plus unresolved proof conditions for `criterion-alignment-review`.
- **Clarify or stop:** Stop rather than invent a scenario, threshold, expected
  outcome, or evidence type when the required product meaning is unresolved.

Create Feature Acceptance Criteria as user-observable completion standards. Reference
every Feature Rule through `verifies` and every Feature Requirement through
`verifiesRequirements` from at least one Criterion. Use concise
Given/When/Then-inspired scenarios when they clarify business behavior.

Create Context Verification Criteria with:

- stable Rule refs in `verifies`;
- one form: `scenario`, `measure`, `review`, `experience`, or `contract`;
- conditions, expected outcome, and the type of future evidence.

Cover every Context Rule with at least one Criterion. Let one Criterion cover multiple
related Rules when their proof is cohesive.

State what must be proven, not how to implement or test it. Do not choose APIs,
databases, components, test frameworks, test code, performance tools, or deployment
mechanisms. When a measurable target is missing, preserve it as a clarification
question instead of inventing a number. Do not use circular statements such as
"meets the confirmed requirements" or vague outcomes such as "fast enough."

Do not generate or run actual tests and do not claim that evidence already exists.
Do not self-certify that declared criterion refs are semantically aligned; leave that
judgment to the independent criterion review.
