---
name: hexagonal-solution-review
description: Review a Solution Draft for Specification fidelity and hexagonal architecture consistency.
---

# Hexagonal Solution Review

Check that Plans faithfully implement accepted Specification facts, isolate application
coordination from adapters, keep dependency direction toward the application and domain
core, and define changes and decisions clearly. Identify the smallest local correction
or clarification needed. Do not write code, rewrite the Draft, request upstream
Artifact revision, or decide material trade-offs for the user.

Treat the current Specification Artifact and declared Specification Base snapshot as
read-only. If a fact is merely missing and no accepted knowledge conflicts, request the
smallest local user clarification. If the current Artifact conflicts with the Base,
produce the declared structured terminal conflict report instead: identify affected
references and Artifacts plus the user decision needed. Never modify assumptions,
reopen Specification, or continue the same Run after a conflict.
