# Independent functional baseline

This baseline was frozen from reference source code, test behavior, runtime
configuration, and public entry points before reading the reference `.source/`
design documents.

## Business capabilities

1. Accept non-empty Markdown/plain-text itinerary input under a bounded byte
   limit and convert it to a versioned Travel document.
2. Validate untrusted YAML/JSON safely: reject unsafe YAML constructs, duplicate
   keys, invalid UTF-8, excessive size/depth/nodes, unknown core fields, duplicate
   IDs, sequence/date/time/locale/timezone errors, and unsupported versions.
3. Preserve namespaced extensions while validating the first-party structured
   Activity Details extension.
4. Attempt at most one repair of an invalid conversion result; never accept a
   still-invalid repair.
5. Default entirely missing trip dates from tomorrow in a configured timezone;
   normalize only malformed optional enrichment without hiding invalid core data.
6. Enrich missing coordinates through bounded, concurrent, deadline-controlled
   geocoding while preserving the original itinerary and emitting warnings on
   failure or uncertainty.
7. Preview every activity with a compatible pluggable Renderer. Provide list and
   map choices, deterministic fallback, configuration validation, load timeout,
   and abort behavior. A map never performs geocoding or implies a route.
8. Translate controlled text only, preserve structural identity, validate target
   language plausibility, and keep conversion/publication usable when translation
   is pending or fails.
9. Keep unpublished translation cache device-local and best-effort. Persist a
   localization server-side only after publication exists.
10. Publish an anonymous, unlisted, immutable snapshot with validated Renderer
    configuration. Repeating the same idempotency key and semantic request returns
    the same publication; conflicting reuse or attempt exhaustion fails safely.
11. Read a publication in a requested supported locale, return explicit source,
    ready, processing, failed, missing and fallback facts, and allow on-demand
    localization without blocking original content.
12. Delete atomically with a high-entropy bearer credential whose digest—not the
    raw credential—is stored. Not-found and credential mismatch are intentionally
    indistinguishable.
13. Expose REST creator/share APIs plus Streamable HTTP MCP with exactly a protocol
    discovery tool and an idempotent publication tool. Approval alone is never
    treated as a successful publication receipt.
14. Protect configured production conversion/publication/localization operations
    with independent rate limits and Turnstile boundaries; keep liveness free of
    provider/secret initialization and make readiness fail closed.
15. Run both locally and on an edge Worker through ports for AI, translation,
    geocoding, storage, clock, crypto, Renderer catalog, and background scheduling.

## Independent acceptance oracle

- Reference typecheck passes.
- Reference suite passes 140 tests and 939 assertions.
- A generated solution is evaluated against the behavior above, not against its
  own generated Specification.
- Required experimental scenarios: safe conversion, invalid structure rejection,
  renderer fallback, failure-tolerant enrichment/localization, immutable and
  idempotent publication, deletion authorization, locale fallback, machine
  protocol discovery/publication, and bounded high-cost boundaries.
- Architectural quality is evaluated for dependency direction, deterministic
  domain behavior, explicit ports, immutable publication semantics, error privacy,
  edge-runtime safety, and evidence-backed validation.

