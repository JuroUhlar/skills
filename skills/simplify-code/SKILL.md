---
name: simplify-code
description: Use when asked to simplify a branch diff, PR, file, or subsystem, trim dead weight after a design pivot, or delete unnecessary code before review or merge. Skip for multi-step module refactors, whole-codebase architecture reviews, or bug-hunting reviews.
metadata:
  inspiration:
    - https://skills.kitlangton.com/skills/simplify/SKILL.md
---

# Simplify code

Reduce implementation to it's inherent complexity, remove any accidental complexity.

Cut unnecessary concepts, state, indirection, and unused work instead of chasing shorter lines. Preserve real capabilities, error behavior, and public contracts unless the user confirms a contract change; removing a feature is a human product call, never a cleanup. Run this on a branch diff before [`code-review`](../code-review/SKILL.md) so review and CI check the smaller diff, or on an existing file or subsystem.

## What to cut

- **Leftover code from earlier approaches:** helpers, scripts, flags, and config edits left behind after a requirement or design path changed.
- **Custom code replaced by built-ins:** scripts, parsers, helpers, or workflow steps that repeat work a standard library built-in, existing repo utility, dependency, framework, CI action, or SDK already handles.
- **Config and build ripples:** edits to linters, typecheckers, test runners, or CI setup that exist only to support a small helper you can inline or delete.
- **Derivable or duplicated state:** stored fields, flags, hand-synced lists, enums, or schemas that can be computed or generated from one source of truth.
- **Leaky internal APIs and dead parameters:** internal interfaces that expose details [Deep modules](../core-principles/SKILL.md#deep-modules) should hide, parameter sprawl, or optional inputs, env vars, flags, and return values that every caller passes the same way or ignores.
- **One-caller wrappers:** functions, classes, or files that only forward arguments or hide a few straightforward lines.
- **Unused work:** computations, fetches, or passes whose result is discarded or already computed earlier. Unprofiled hot-path tuning belongs to [`hill-climb`](../hill-climb/SKILL.md) and [Cheapest fix first](../core-principles/SKILL.md#cheapest-fix-first), not here.
- **The inversion check:** ask how you would delete 40 to 50% of the target code while keeping the exact same behavior. Aiming for roughly half forces you to spot a whole redundant layer rather than trimming individual lines.

## What to keep

- Keep real error handling, input parsing at boundaries, and tests that guard observable behavior (see [Interfaces: where tests go](../tdd/SKILL.md#interfaces-where-tests-go)).
- Before deleting code that looks odd or overly defensive, check git history, PR comments, and repo docs (`ADRS.md`, `SPEC.md`) so you do not undo an intentional workaround or past decision.

## Process

1. **Set the scope and inspect fresh:**
   - **Branch diff or PR** (default when on a branch with unmerged changes, or called from [`pmode`](../pmode/SKILL.md) or [`stage-pr`](../stage-pr/SKILL.md)): inspect `git diff origin/<base>...HEAD` plus local edits and the PR goal or spec. Stay inside the branch's scope and inspect every added helper, parser, wrapper, and config edit rather than only the latest commit.
   - **File or subsystem:** inspect the named files and their callers directly. Delete in place here; moving or merging modules belongs to [`improve-codebase-architecture`](../improve-codebase-architecture/SKILL.md).
   - On repeat passes, re-read the current files and callers fresh so cuts that exposed new redundancy get caught.
2. **Fan out only on large scopes** (over roughly 300 non-test lines or more than 5 files): run 3 parallel read-only `thinker` subagents across separate lenses, then pass all raw reports without pre-filtering into one skeptical `thinker` subagent to challenge every cut against real callers, versions, and tests.
   - Dead code, leftovers, and one-caller wrappers
   - Derivable state, reimplemented built-ins, and unused work
   - Leaky internal APIs, parameter sprawl, and the inversion check
3. **Reject churn and propose cuts:** skip cosmetic rewrites and edits that move complexity into a neighboring file instead of deleting it; a clean pass with zero edits is a good result. Report a short numbered list of verified cuts with affected files, approximate line reduction, and trade-offs. Wait for confirmation when a cut changes a public interface or how callers invoke the code; inside an autonomous playbook, apply safe internal cuts directly.
4. **Verify and stop:** run affected tests, lint, typecheck, and build after applying a logical group of cuts, and report anything you could not verify. Stop after one pass on a branch diff, or when a file or subsystem pass finds no verified cut.
