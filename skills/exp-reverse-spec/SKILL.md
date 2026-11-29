---
name: exp-reverse-spec
description: Use when the user invokes exp-reverse-spec to extract an outside-in behavior spec from existing code and surface bugs, contradictions, and missing edge cases.
disable-model-invocation: true
metadata:
  inspiration:
    - https://gist.github.com/steveruizok/83ae5c53f2784ebf8f5fe0a3fb94480f
---

# Reverse spec

Extract an outside-in behavior spec from existing code so contradictions, swallowed errors, and missing edge cases stand out. Implementation code scatters one user-facing flow across many files; forcing every path into one uniform matrix exposes gaps that reading code line by line hides.

## Rules

- **Describe observable behavior, not implementation.** Write what a caller or user observes ("retries twice, then rejects with `TimeoutError`"), never internal mechanics ("increments `attempt`"). Add a short `> Technical note:` only when an internal detail changes what callers expect.
- **Use one uniform matrix everywhere.** Apply the same phases, variant columns, and interrupt/failure rows to every unit in scope. Empty cells and awkward explanations are how hidden bugs show up.
- **Never smooth over strange behavior.** Document exactly what the code does, not what it probably meant to do. Log every surprise, contradiction, or undocumented quirk for triage.
- **Draft from code, then confirm on the running build.** Read source and tests first, then verify suspicious or unclear paths against the real build (or mark them `code-only` with why they were not run).
- **Keep source read-only.** Do not edit product code during the pass. Finish the spec and triage list first.

## Scale to scope

- **Focused scope (default: one feature, SDK surface, proxy route, or CLI):** write one spec document with the triage list at the end.
- **Whole-product scope (many features or tools):** create a small folder with `README.md` (scope, commit SHA, coverage table), `GLOSSARY.md`, one pilot doc written first to lock in depth, and `bug-triage.md`.

## Workflow

### 1. Lock scope and matrix

Before writing, settle the target scope, exact commit SHA (`git rev-parse --short HEAD`), and four matrix constants (see [`references/matrices.md`](references/matrices.md) for SDK, proxy/API, CLI, and UI archetypes):

- **Unit and lifecycle phases:** start, immediate exit, active or in-flight work, and finish.
- **Variant axis:** options, flags, headers, auth/roles, config, or state that change behavior.
- **Fixed interrupt and failure list:** cover all five universal families (explicit abort, mid-flight re-entry, environment or upstream failure, external state change, channel or context loss).
- **Cross-cutting concerns** in fixed order (errors, retries/idempotency, auth, caching, visible side effects).

### 2. Draft from code and tests

Trace real entry points, state transitions, middleware, error handlers, and default values.

Fill every cell of the matrix; write `"no effect"` or `"unhandled"` explicitly instead of skipping rows. Whenever behavior looks inconsistent, undocumented, or broken, record it under `Surprises and open questions` with `file:line`.

### 3. Audit across units

Read the finished draft as a caller, not an implementer. Flag:

- **Asymmetries:** sibling methods, routes, or flags that handle the same error or edge case differently.
- **Dead or ignored options:** inputs accepted by the interface that have no effect or get overwritten.
- **Missing cleanup:** leaked timers, partial writes, orphaned locks, or stale UI/cache state on abort or error.
- **Silent fallbacks and terminology drift:** swallowed failures, inconsistent error shapes, or two names for one concept.

### 4. Verify surprises on the running build

Run targeted checks (real build, SDK call, proxy request, CLI invocation, or browser run) on every surprise and high-risk path. Mark each checked finding `verified` and each unchecked one `code-only`.

### 5. Output the triage list

Deduplicate all surprises into a severity-ordered list with:

- Observed behavior vs what a reasonable caller would expect.
- Minimal reproduction steps and code cause (`file:line`).
- Decision needed: `bug fix` or `product call`.

Wait for the user to choose which findings to fix, document, or file before editing code or opening issues.
