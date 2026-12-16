---
name: simplify-diff
description: Use when asked to simplify a branch diff, PR, or recent changes, trim dead weight after a design pivot, or audit what can be deleted before review or merge. Skip for whole-codebase architecture reviews or bug-hunting reviews.
---

# Simplify diff

Cut unnecessary code from a diff once the final shape is clear. Run this before [`code-review`](../code-review/SKILL.md) so review and CI check the smaller diff, or before human review when a draft PR went through major pivots.

## What to cut

- **Leftover code from earlier approaches:** helpers, scripts, flags, and config edits that only existed for a requirement or design path that was later removed.
- **Custom code replaced by platform or tool built-ins:** scripts, parsers, helpers, or extra workflow steps that recompute values a stdlib built-in, existing project dependency, build tool, framework, CI action, or SDK already handles.
- **Config and build ripples:** edits to linters, typecheckers, test runners, or CI setup that exist only to support a small helper you can inline or delete.
- **Duplicated sources of truth:** hand-synced lists, enums, or schemas repeated across files when one source can generate or validate the others.
- **Dead parameters and unused outputs:** optional inputs, environment variables, feature flags, or outputs that every caller passes the same way or ignores.
- **One-caller wrappers:** functions, classes, or files that only forward arguments or hide a few straightforward lines. See [Deep modules](../core-principles/SKILL.md#deep-modules).

## What to keep

- Keep real error handling, input parsing at boundaries, and tests that guard observable behavior (see [Interfaces: where tests go](../tdd/SKILL.md#interfaces-where-tests-go)).
- Keep constraints recorded in `ADRS.md`, `SPEC.md`, or PR comments. Check git history before deleting code that looks odd (see [Be lazy](../core-principles/SKILL.md#be-lazy)).

## Process

1. Read the full diff against the base branch (`git diff origin/<base>...HEAD` plus any local edits) and the PR goal or spec. Inspect each newly added helper, parser, or validator as well as dead wrappers. Do not judge only the latest commit.
2. For each candidate deletion, verify that the replacement works with the actual tools, versions, and callers in the repo before proposing it.
3. Report a short numbered list of concrete cuts with the affected files, approximate line reduction, and any trade-offs. Wait for confirmation when a cut changes a public interface or how callers invoke the code. Inside an autonomous playbook, apply safe internal cuts directly.
4. Re-run the targeted checks (tests, lint, build) after applying cuts and stop after one pass.
