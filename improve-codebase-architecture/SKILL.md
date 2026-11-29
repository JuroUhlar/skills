---
name: improve-codebase-architecture
description: Use when asked to improve, review, or find refactoring opportunities in a codebase's architecture or structure, not a single diff.
metadata:
  inspiration:
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/improve-codebase-architecture
    - https://github.com/cursor/plugins/tree/main/pstack/skills/architect
---

# Improve codebase architecture

Evaluate codebase structure against the architecture checklist below, using [`core-principles`](../core-principles/SKILL.md) to judge trade-offs.

## Read the "no"s first

Read `GLOSSARY.md`, `SPEC.md` (if present), and recorded architecture decisions in `ADRS.md` (or `docs/adr/` or `CONTRIBUTING.md` if the repo stores them there) before proposing changes. Do not re-suggest an approach a recorded decision rejected unless the friction is real enough to reopen it. When it is, say so explicitly (for example, "contradicts the 'no ORM' constraint, worth reopening because...").

## Architecture checklist

Evaluate the codebase or target area against five properties:

- **Deep, domain-shaped modules:** related logic lives together behind a small interface instead of bouncing across thin wrappers or pipeline folders (`load`, `validate`, `transform`, `save`). See [Deep modules](../core-principles/SKILL.md#deep-modules) and [Model the domain](../core-principles/SKILL.md#model-the-domain).
- **One-way dependencies:** imports flow in a clear direction without circular dependencies, and callers cannot import module internals.
- **Single ownership:** each piece of state, shared limit (such as timeouts, retries, or auth), and core task has one owner and one supported path, with dead or deprecated paths removed. See [Locally right is globally right](../core-principles/SKILL.md#locally-right-is-globally-right).
- **Clean edges and domain types:** untrusted input is parsed into domain types at the boundary, and invalid states are ruled out by types rather than type casts, always-set optional fields, or repeated workarounds. See [Parse, don't validate](../core-principles/SKILL.md#parse-dont-validate) and [Make wrong state unrepresentable](../core-principles/SKILL.md#make-wrong-state-unrepresentable).
- **Testable at real interfaces:** core behavior can be tested through public module interfaces without mocking internals or extracting awkward pure helpers just for tests. See [Interfaces: where tests go](../tdd/SKILL.md#interfaces-where-tests-go).

## Choose the mode

Pick the mode that matches the request:

### Targeted fix

Use this when the user names a specific pain point or module and wants concrete ways to fix it.

1. Inspect the named area, its callers, and its tests against the checklist above.
2. Propose 1 to 2 distinct structural options directly in chat (apply [Design it twice](../core-principles/SKILL.md#design-it-twice) when there is a real trade-off), with the files affected, what moves or merges, and the payoff of each.
3. Recommend one option and wait for the user to pick before designing interfaces or moving code.

### Full codebase audit

Use this when asked to audit the whole codebase or find high-value refactoring opportunities.

1. Read a long stretch of `git log` and rank files and directories by how often they change. Focus on hot areas first, because refactoring stable code nobody touches rarely pays back.
2. Evaluate the hot areas against every item in the architecture checklist, noting both what already holds and where real friction lives.
3. Write one self-contained HTML report to the OS temp directory (`architecture-review-<timestamp>.html`), open it, and give the user its path. Leave nothing in the repo.
4. Start the report with a short scorecard across the five checklist items, then include one card per refactoring candidate:
   - **Files:** the files involved.
   - **Problem:** the friction, written in the glossary's domain terms.
   - **Change:** what would move or merge, in plain words.
   - **Payoff:** what becomes easier to change or test.
   - **Before and after:** a side-by-side Mermaid diagram (calls or dependencies), loaded from a CDN.
   - **Strength:** a badge marked `Strong`, `Worth exploring`, or `Speculative`.
5. End with the candidate you recommend doing first and why. Do not design interfaces yet; ask which candidate to explore.

## Explore the pick

- Walk through the chosen fix with the user using [`grill-me`](../grill-me/SKILL.md) to settle constraints, the module's interface, and which tests survive.
- When designing a new interface with no precedent, [design it twice](../core-principles/SKILL.md#design-it-twice).
- Before moving code, pin current behavior with tests or a baseline check (see the [Refactor playbook](../pmode/SKILL.md#refactor)).
- After a refactor establishes a cleaner boundary or single owner, lock it in with [`improve-codebase-guardrails`](../improve-codebase-guardrails/SKILL.md) (such as an import boundary or banned-call rule) so new code cannot bypass it.
- If the user rejects a candidate for a lasting reason, offer to record it in `ADRS.md` (see [Record the "no"s](../improve-codebase-docs/SKILL.md#record-the-nos)) so future reviews do not re-suggest it.
