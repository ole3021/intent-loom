# Narra Loom v3 evaluation workspace

This directory is an isolated black-box-style validation workspace for Intent
Loom v3. The sibling `narra-loom` repository remains read-only.

- `baseline/` contains facts independently derived from reference code/tests.
- `inputs/` contains the simulated user Intent and later Stage inputs.
- `generated-app/` is the implementation produced during the Implementation Stage.
- `intent/` and `.intent-loom/` are produced by the actual v3 runtime.
- `evidence/` contains independently executed validation evidence.

