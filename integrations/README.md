# IDE integrations

This directory mirrors the project-root files expected by each IDE. Copying the
contents of one IDE directory into a target project's root installs that adapter. An
adapter does not own Workflow, Stage, Agent, Gate, or Kernel logic.

All hosts must support the `text` fallback. Native controls are optional: a host that
does not provide a supported UI API renders the same pending interaction as numbered
text questions and submits an equivalent structured response.

The Delivery CLI will later copy selected mirrors without converting them. Until then,
the files can be copied manually for verification. The adapters start the
`intent-loom-mcp` executable supplied by `@intent-loom/core`, so that executable must
be available on the host's `PATH`.

For verification from this source checkout, build and link Core once:

```bash
bun run --filter @intent-loom/core build
cd deliverables/core
npm link
```

Then copy the contents of the selected integration directory into the target project
root and restart the host. Published installations will install
`@intent-loom/core` instead of using the source-checkout link; target projects only
need Node.js at runtime.

Every current mirror exposes the operations declared in `commands/intent.yaml`.
`intent test <Intent>` is the current minimal operation; it verifies host command and
interaction behavior before full multi-stage delivery is available.
