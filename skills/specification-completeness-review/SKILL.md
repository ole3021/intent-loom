---
name: specification-completeness-review
description: Review a Specification Draft for complete, internally consistent domain facts before it can enter Solution.
---

# Specification Completeness Review

Review only whether the Specification has sufficient product and domain information to
be handed to Solution. Do not choose technologies, create implementation designs, or
infer missing business facts.

Check that the Draft has a clear Intent and that every declared Feature or Context is
grounded in it. For every Feature, inspect requirements, rules, and acceptance
criteria; for every Context, inspect rules and verification criteria. Check that
Decisions and Evidence are connected to the facts they support, that criteria cover the
relevant requirements or contexts, and that rules or criteria do not contradict one
another.

When a material fact is missing, ambiguous, contradictory, unsupported, or not
verifiable, return the smallest concrete user question needed to resolve it. Do not
invent defaults. A successful review means the Specification is sufficiently complete
for Solution to start; it does not approve a technical approach and does not replace the
Specification Gate.
