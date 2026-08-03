# Development Guide

This document contains repository setup, workspace, build, validation, and
contributor workflows. The root README is reserved for framework concepts and
user-facing documentation.

## Repository workspace

- `packages/core` contains the publishable `@intent-loom/core` package.
- `packages/cli` contains the publishable `@intent-loom/cli` executable.

Bun provides the repository development toolchain, dependency installation,
workspace links, tests, and CLI bundling. Published core and CLI artifacts run
on Node.js and do not require Bun. Turborepo orchestrates package tasks and
caches their results. Biome handles formatting, import organization, and
linting. TypeScript performs semantic type checking.

## Setup

Development requires Bun 1.3.14 and Node.js 22 or newer. Bun drives the
repository workflow; Node.js validates the runtime used by published artifacts.

Install dependencies from the repository root. Bun is the only supported package manager;
do not use pnpm, npm, or Yarn because they do not share this repository's lockfile and
workspace resolution:

```bash
bun install --frozen-lockfile
```

## Development workflow

### Local fixes

Apply formatting, organize imports, and apply safe Biome lint fixes:

```bash
bun run fix
```

### Before committing

Run all code-quality checks, builds, type checks, and tests without modifying
source files:

```bash
bun run check
```

### Continuous integration

Use Biome's read-only CI command, then run builds, type checks, and tests across
the workspace:

```bash
biome ci .
turbo run build typecheck test
```

### Before publishing

Run the complete validation suite, including distributable builds:

```bash
bun run check
```

## Focused commands

Use focused commands when investigating or iterating on one concern:

```bash
bun run typecheck
bun run test
bun run build
```

Build one package and its dependencies:

```bash
bun run --filter @intent-loom/core build
bun run --filter @intent-loom/cli build
```

After building, run the CLI directly:

```bash
node ./packages/cli/dist/index.js
```

## Command responsibilities

- `fix` is the only quality command that rewrites source and configuration
  files. It formats files, organizes imports, and applies safe Biome fixes.
- `check` is the non-fixing local quality gate. It checks the repository with
  Biome, then generates ignored build artifacts and runs type checking and tests
  through Turborepo.
- `typecheck` and `test` are focused diagnostic commands. Biome checks run through
  `check`; the repository intentionally has no duplicate `lint` script.
- `build` produces the distributable package artifacts.
