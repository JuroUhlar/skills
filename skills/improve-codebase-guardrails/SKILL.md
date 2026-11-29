---
name: improve-codebase-guardrails
description: Use when asked to add or improve linters, type checks, import rules, CI checks, or tests that guard a codebase, or after a mistake or review correction that shouldn't happen again.
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/correct
    - https://github.com/cursor/plugins/tree/main/pstack/skills/principle-encode-lessons-in-structure
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/retro
---

# Improve codebase guardrails

Change the repo's structure and automated checks so known mistakes fail automatically instead of relying on memory or human review.

Design for a contributor who reads only the files they opened, copies the nearest example, and takes the shortest path that compiles. A change that looks right from one file must be right for the whole repo (see [Locally right is globally right](../core-principles/SKILL.md#locally-right-is-globally-right)).

## Guardrails checklist

Evaluate the repo against six categories:

- **Wired CI checks:** package scripts, pre-commit hooks, and CI workflows all run, and their config files are actually read by the installed tool version rather than silently ignored or skipped. Missing lint, type-check, or test runs in CI is always the first gap to fix.
- **Formatting and strict compiler flags:** auto-formatting and strict type-checking flags are enabled and enforced in CI.
- **Linting:** high-signal safety rules are turned on. For TypeScript repos, see [`@cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config) or tighten the repo's existing linter similarly.
- **Dead code, diff checks, and import boundaries:** unused code, weakened tests, test-only branches, and forbidden imports fail automatically. For  TypeScript repos, see [Fallow](references/fallow.md) or a similar tool.
- **Workflow security:** for GitHub Actions workflows, use [zizmor](https://github.com/zizmorcore/zizmor) or similar tool in CI to check every workflow for:
  - unpinned actions
  - missing `permissions:` blocks
  - checkout credentials left on disk
  - template injection
- **End-to-end and regression verification:** behavioral tests, a project verification skill, or performance benchmarks guard flows where silent regressions matter (see [`tdd`](../tdd/SKILL.md) and [`create-verification-skill`](../create-verification-skill/SKILL.md)).

## Choose the mode

Pick the mode that matches the request:

### Targeted fix

Use this after a bug, revert, review correction, or refactor that should stay enforced.

1. Read the repo's existing check commands and CI workflows first so you extend what is wired instead of adding a competing tool.
2. Group the failure into a mistake class. One real occurrence is enough to guard a class; do not wait for a repeat.
3. Check for related occurrences across:
   - recent commits and reverts
   - PR review comments
   - agent instruction files
   - workaround comments in code
4. Turn single-owner refactors ("all HTTP calls go through `http.ts` now") into banned-import or banned-call rules excluding the owner file.
5. Pick the highest level in [Hierarchy of constraints](#hierarchy-of-constraints) that holds, then prove the check is wired.

### Full guardrails audit

Use this when hardening a repo from scratch or auditing its automated checks end to end.

1. Read package scripts, pre-commit hooks, and CI workflows, and grade the repo against every item in the **Guardrails checklist**.
2. Scan recent git history, review comments, and agent instruction files for recurring mistake classes and prose rules that belong in automated checks.
3. Report what passes, the top gaps ranked by payoff, the level chosen in [Hierarchy of constraints](#hierarchy-of-constraints) for each, and ask which gaps to land first.

## Hierarchy of constraints

Fix each mistake class at the highest level that works so lower layers stay thin and human review acts as a sensor, not a recurring gate. Drop a level only after explaining why the level above cannot hold.

### 1. Architecture: the mistake cannot be expressed

- Give each piece of state one owner and each task one supported path.
- Hide internals so wrong imports fail to resolve.
- Generate derived lists from one source of truth instead of hand-syncing them.
- Put shared limits (such as timeouts, auth, and size caps) in the single entry point every caller passes through instead of copying them into each caller.
- Delete old patterns and dead code so nobody copies them.
- For larger structural refactors, use [`improve-codebase-architecture`](../improve-codebase-architecture/SKILL.md).

### 2. Types: the mistake does not compile

- Apply [Make wrong state unrepresentable](../core-principles/SKILL.md#make-wrong-state-unrepresentable) and [Parse, don't validate](../core-principles/SKILL.md#parse-dont-validate):
  - sum types instead of loose optional fields
  - branded primitives for distinct IDs
  - exhaustive switches
  - types derived from the owning schema
- Turn on the compiler's strict flags before writing custom types.

### 3. Lint or CI check: the mistake fails the build

- Write error messages that name the exact file, type, or function to use instead.
  - BAD: `no-restricted-syntax: toFixed is not allowed`
  - GOOD: `Use money.format() from src/money.ts; toFixed rounds incorrectly for currency`
- Add import-boundary rules between modules and layers when the language cannot hide internals. Fence folders that already have clean one-way imports first, and untangle cyclic folders in a separate PR instead of freezing the cycle.

### 4. Test: the mistake fails a test

- Test behavior through the public interface (see [Interfaces: where tests go](../tdd/SKILL.md#interfaces-where-tests-go)).
- Reserve tests for wrong runtime results. Catch wrong shapes at levels 1 to 3.

### 5. Prose rule: nothing fails

- Keep prose only for judgment calls that no automated check can make. Put it in the repo's standards or agent instruction file (see [`improve-codebase-docs`](../improve-codebase-docs/SKILL.md)).
- Place the rule where contributors will see it and show the failure it prevents.
- Delete the prose rule in the same change once a higher-level check replaces it.

## Calibration and rollout

- **Strictest is not the goal:** turn on every rule the codebase already passes, because it costs nothing. Leave off rules that produce noise for the project type.
- **One tool per concern:** do not run two tools that check the same thing with different rules or thresholds (such as two complexity checkers).
- **Count legitimate uses before blocking:** a rule or hook that blocks valid work (new dependencies, justified suppressions, required approvals) causes people to ignore or bypass CI. Set those checks to `warn`, or improve the instructions instead of failing the build.
- **Fail only on new occurrences:** when a bad pattern is already widespread, use a baseline file, a diff-scoped check, or a count limit that only goes down.
- **Climb on repeats:** when a mistake recurs despite a prose rule, or when a check keeps getting suppressed, move the guard up a level or fix the check in the same change.

## Prove each check is wired

- Plant a real violation (or reproduce a past mistake) and run the exact command CI runs to confirm a non-zero exit, then confirm it passes on the fix. Silent misconfigurations only show up when you test the wired command.
- Run the same check command locally and in CI.
- Put any suppression on the offending line with a short reason.
- When a check itself is wrong, fix or remove it in its own commit or PR. Never skip, disable, or weaken a gate inside the feature work it guards.

## Report

For each mistake class or baseline gap, state the evidence (commits, review comments, or missing category), the level chosen, and why a higher level could not hold.
