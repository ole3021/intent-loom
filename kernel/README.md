# Specification Kernel MVP

This directory implements the smallest declaration-driven Kernel loop that can
run a test-only `workflow/specification-mvp` fixture through the existing
Specification Stage.

## Run it

From the repository root:

```bash
bun --cwd kernel test
bun run ./kernel/simulations/run-scenarios.ts
```

The simulation command executes three controlled product scenarios and writes
its latest report to:

```text
.loom/kernel-simulations/latest-report.json
```

Every Run is persisted independently from its final named Artifacts:

```text
.loom/kernel-runs/<run-id>/definition.json
.loom/kernel-runs/<run-id>/run.json
.loom/kernel-artifacts/<run-id>/<output-slot>.json
```

## Programmatic entry

`Kernel.createRun()` resolves and fixes the declarations into a persisted Run
Definition. `Kernel.run()` advances the stored Step graph with controlled Agent
and Interaction adapters. Calling `Kernel.run()` again resumes the same Run
Definition, even if declaration files have changed since creation.

The controlled adapters accept named Draft Artifacts under an `artifacts`
envelope, structured Step Results, and user answers. Agent Steps still invoke
the Agent Adapter; the test adapter replaces the real model integration with
scripted responses. This verifies Kernel orchestration without making tests
depend on a model provider.

The runner has a finite `maxSteps` budget per invocation. In addition, Gate
rejections persist a Draft/result fingerprint across invocations. By default,
three identical rejected fingerprints fail with `NON_CONVERGING_REVISION`.
Together these bounds cover both in-process graphs and host-driven revision
loops that span multiple submissions.

Output Artifact declarations carry a strict JSON `instanceSchema` and a
validated `instanceExample`. Kernel validates submitted Artifact values at the
Agent boundary; a mismatch remains retryable on the same Agent Step and is
returned in the refreshed work request under `submissionErrors`. Deterministic
Gate rejection reasons are returned separately under `gateFeedback`.

## Current boundary

- Exactly one linear Workflow Stage is supported.
- The single-stage MVP Workflow is a Kernel test fixture. It is copied into an
  isolated definition root for tests and simulations, and is not bundled with
  Core.
- Supported Step types are `agent`, `interaction`, `decision`, and `gate`.
- Decision expressions only support safe equality checks against JSON scalar
  values.
- Local persistence is atomic at the individual file level; distributed
  scheduling, concurrent writers, locking, migrations, and multi-Stage handoff
  are not implemented.
- The current Artifact declaration defines top-level components. Nested
  Specification checks are provided by traceability and required-relation
  Rules; a richer nested Artifact schema remains future work.
