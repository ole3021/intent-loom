# Intent Loom

Intent Loom is a declarative engineering framework and runtime for AI-assisted software development.

Its goal is not to let a model replace engineering judgment. Instead, through progressive discovery, it helps teams turn a project's Intent into domain understanding, architectural decisions, implementation changes, and usable outcomes. Along the way, it preserves traceable Artifacts, Decisions, and governance records. As a project evolves, AI can use the confirmed intent, feature designs, and engineering facts to support the next iteration.

The aim is to keep a project's functionality, design, and code comparable, readable, and understandable over time—rather than allowing repeated AI-assisted iterations to erode its boundaries, context, and maintainability.

## Core Principles

* **Faithful Intent representation**: The system records goals, constraints, and context that users have provided or explicitly confirmed. An Agent's inferences, assumptions, or technical preferences must never be represented as user facts.
* **Declarative, autonomous Workflows**: Workflows, Stages, Steps, Artifacts, and Gates are defined as declarations. Kernel advances only declared paths; Agents cannot alter routing or bypass governance.
* **Stage Artifact first**: Stages hand off governed Stage Artifacts, rather than relying on chat context, prompts, or model memory.
* **Controlled project Bases**: An Artifact answers the current Intent; a Stage-owned Base is the pinned project-level accepted-knowledge snapshot. Only the Kernel can admit verified Artifacts through the Stage's controlled merge contract.
* **Traceable verification**: Important requirements, Decisions, Artifacts, and Evidence should have explicit relationships so that later solutions, code, and verification results can be traced to their basis.
* **Platform neutrality**: Kernel is not tied to a particular IDE or model. Different hosts connect through the MCP Bridge and use their own Agents, models, and interaction surfaces.

## Design Foundations

### Domain-Driven Design (DDD)

Intent Loom starts with business language rather than technical solutions. It uses concepts such as Intent, Feature, Rule, Context, and Decision to progressively establish a shared domain language and, when enough information is available, appropriate domain boundaries.

### Extreme Programming (XP)

Intent Loom follows XP's principles of minimal commitment, fast feedback, and continuous improvement. It adds only the information needed for the current stage to be reviewable, traceable, and verifiable. When information is missing, it asks for clarification rather than guessing or designing prematurely.

### Hexagonal Architecture

Intent Loom separates business logic from framework and infrastructure concerns. Port contracts define the boundaries for the business flow, while Adapters connect the framework and infrastructure to real external services.

## Engineering Lifecycle

Intent Loom's target lifecycle consists of five Stages, collectively called **S-O-L-V-E**:

```text
Specification (S) → Solution (O) → Implementation (L) → Verification (V) → Evolution (E)
```

| Stage | Purpose |
| --- | --- |
| **Specification** | Clarify goals, scope, constraints, business rules, and verifiable criteria. |
| **Solution** | Form an implementable solution within the constraints of the Specification. |
| **Implementation** | Turn the solution into controlled engineering changes. |
| **Verification** | Demonstrate that the implementation satisfies the accepted Specification and Solution. |
| **Evolution** | Manage the next iteration using feedback, runtime facts, and new Intent. |

Each Stage begins with input Artifacts and explicitly declared, pinned Base dependencies, then forms a Draft during its work. A Draft becomes a handoff-ready Stage Artifact only after it passes the applicable Gate. The verified Artifact, new immutable Base snapshot, independent provenance ledger entries, and downstream handoff references publish together through a Completion Manifest.

> **Current status:** The MVP executes Specification and Solution sequentially for the integration-test Workflow. Implementation, Verification, and Evolution remain declared architecture and roadmap stages rather than complete executable flows.

## Core Concepts

| Concept | Meaning |
| --- | --- |
| **Intent** | The original goal and context that a user wants to achieve, improve, or resolve. |
| **Workflow** | A path defining the Stages that a piece of work passes through. |
| **Stage** | A controlled unit of work that declares its inputs, outputs, and internal Step graph. |
| **Artifact** | An identifiable, reviewable, traceable engineering record. |
| **Base** | A Stage-owned project-level accepted-knowledge snapshot, with logical version and content digest. |
| **Completion Manifest** | The atomic publication record tying verified Artifacts, a new Base snapshot, provenance ledger entries, and downstream handoff together. |
| **Draft** | A working Artifact that has not yet passed its applicable Gate. |
| **Gate** | A deterministic governance rule executed by Kernel to decide whether an Artifact may be handed off. |
| **Run** | A traceable, pausable, resumable controlled execution. |

## Current Usage

After completing IDE integration, start the minimal Specification loop from an Intent:

```text
/intent test Design an application for managing gym member classes and store revenue statistics.
```

This Command starts the ordered Specification → Solution Workflow. Each Stage may pause for clarification and resumes only that same Stage. Once a Stage's review and Gates pass, its governed Artifact and the exact updated Base snapshot become read-only inputs to the next declared Stage. A downstream Artifact/Base conflict terminates that Run as `conflicted`; it never rolls back or silently starts another process.

A future new-feature entry point will use the same form:

```text
/intent feat Support monthly course-consumption and revenue summaries by store for members.
```

> **Note:** `/intent test` is currently the only Command available for end-to-end validation. The `/intent feat` Command semantics have been declared to represent the future feature entry point; the complete multi-Stage Feature Workflow is not yet implemented and should not be treated as currently available.

## IDEs and Models

Intent Loom integrates with IDEs through a local MCP Bridge. IDEs use their own Agents and models for understanding, organizing, and reviewing work; Kernel persists Runs, validates submissions, and advances the declared flow. Target projects do not need Bun.

Hosts should present essential progress—such as the Run ID, current Stage, current Step, and whether clarification is pending—without exposing internal routing, Schemas, Gate configuration, or protocol payloads as ordinary conversation.

## Roadmap

* \[ ] Complete the design and validation of Artifacts, Gates, and execution logic for each Stage.
* \[ ] Improve Kernel declaration resolution, Run recovery, governance, and multi-Stage scheduling.
* \[ ] Implement the Solution, Implementation, Verification, and Evolution Stages.
* \[ ] Complete and publish the `intent-loom` CLI and its runtime dependencies.
* \[ ] Complete integration, installation, and interaction support for major IDEs.

## Further Reading

* [Architecture Overview](./docs/architecture/overview.md)
* [Command, MCP Bridge, and Host Interfaces](./docs/reference/commands.md)
* [Project Structure](./docs/reference/structure.md)
* [Development and Extension Guide](./README_DEV.md)
