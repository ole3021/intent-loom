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
.loom/kernel-runs/<run-id>/conflict-report.json
.intent-loom/bases/<base-id>/versions/<logical-version>.json
.intent-loom/bases/<base-id>/ledger/<logical-version>/<output-slot>.json
.intent-loom/bases/<base-id>/manifests/<logical-version>-<run-id>.json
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

Each Stage declares an owned Base, a controlled merge contract, and any
read-only Base dependencies. A Run Definition pins the exact Base logical
versions/content digests and merge-contract version/digest. Once every output
Gate verifies, the merge contract may return only a candidate Base document;
the Kernel alone admits it, creates the immutable snapshot and provenance
ledger, and publishes the verified Artifacts, Base, ledger, and downstream
handoff together through a Completion Manifest. Readers ignore prepared files
without a published Manifest.

A downstream Review can submit the versioned `conflictReport` envelope only
when the Stage declares reference Bases and conflict output. The report is
persisted and the Run terminates as `conflicted`; it is neither a recoverable
clarification nor an execution failure, and it never triggers rollback.

## Current boundary

- Ordered multi-Stage Workflows use the `stages` list as their only progression
  definition. The Kernel advances strictly by persisted list position; reverse
  handoffs, jumps, branches, and automatic Stage reruns are not supported.
- Supported Step types are `agent`, `interaction`, and `gate`. Standard Review dispositions are `accepted` and `needsRevision`; a separate `clarificationRequest` uses the Kernel-managed, Stage-local clarification subflow. Gate `verified: false` returns to the same Stage's `startStep` with `gateFeedback`. Genuine execution failures terminate the Run directly; declarations cannot configure failure routing or generic Decision branches.
- Conditional Interaction requirements only support safe equality checks
  against JSON scalar values.
- Local coordinated publication uses immutable prepared records with the
  Completion Manifest written last, plus pinned Base version/digest conflict
  detection. Distributed transactions, concurrent-writer locks, orphan
  cleanup, and migrations are not implemented.
- The current Artifact declaration defines top-level components. Nested
  Specification checks are provided by traceability and required-relation
  Rules; a richer nested Artifact schema remains future work.
