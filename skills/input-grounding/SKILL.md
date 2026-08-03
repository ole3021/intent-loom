---
name: input-grounding
description: Ground a Stage's work in supplied Artifacts, source material, and explicit confirmations while separating model inference. Use before authoring or reviewing any Stage Artifact.
---

# Input Grounding

Ground the current Stage only in the input Artifacts, explicitly shared Artifacts,
supplied source material, and confirmed decisions available to its Run.

Separate three kinds of information:

- source facts and user-supplied material;
- facts explicitly confirmed by a user or authorized actor;
- model interpretations and unresolved meaning.

Preserve source meaning and provenance. Produce the smallest context needed for the
current task, with stable references to its sources and explicit unresolved questions.
Use the exact `ref` of a supplied `confirmation/...` record when grounding meaning in
an explicit user answer; never relabel that answer as original input.
Do not preload unrelated project material, treat an inference as confirmed fact, or
alter the source Artifact, Stage graph, Gate, or Run state.
