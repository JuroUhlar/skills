---
name: improve-codebase-docs
description: Use when asked to improve, audit, or reorganize a repo's docs, agent instruction files, or glossary, or when deciding whether a design or product decision is worth recording.
metadata:
  inspiration:
    - https://github.com/mattpocock/skills/blob/main/skills/engineering/domain-modeling/ADR-FORMAT.md
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/retro
---

# Improve codebase docs

Keep repo documentation small, accurate, and high-signal so humans and agents read the right constraints without wading through stale caches. Only document what is not obvious from the code.

## File conventions

- **`README.md`:** top-level overview of the project from the user's perspective.
- **`ADRS.md`** (or `docs/adr/` if the repo already uses one): hard-to-reverse architecture decisions, design constraints, product decisions, and rejected alternatives.
- **`SPEC.md` (optional):** external contract and observable behavior for a focused tool, library, CLI, or protocol. Skip or keep high-level for large multi-feature apps where one spec becomes a stale cache.
- **`CONTRIBUTING.md`:** developer workflow (local setup, running checks, PR and release process).
- **`AGENTS.md`:** brief signpost pointing agents to the repo's key docs (`ADRS.md`, `GLOSSARY.md`, `STANDARDS.md`, and `SPEC.md` when present) and always-on rules.
- **`GLOSSARY.md`:** shared domain vocabulary for humans and agents.
- **`STANDARDS.md`:** repo-specific quality rules and conventions for code review that cannot be expressed in automated checks.
- **`SECURITY_MODEL.md` (optional):** threat model, trust boundaries, enforced invariants (rules that must always hold), and owner-confirmed scanner exclusions for repos with non-trivial security boundaries. Create or audit it with [`security-model`](../security-model/SKILL.md); never overwrite GitHub's `SECURITY.md`.
- **Project verification skill (`verify-<app>`):** instructions for running the app end to end and capturing proof instead of guessing from code. Create or audit it with [`create-verification-skill`](../create-verification-skill/SKILL.md).

## Docs checklist

Evaluate a repo's docs and in-code documentation against seven properties:

- **Clear file roles:** each doc has one job matching the conventions above, and every fact lives in one file while other docs link to it.
- **No lookupable caches:** docs explain intent, constraints, and reasoning instead of copying repo details (such as file trees, dependency lists, or API signatures) that go stale silently.
- **Visible constraints:** hard-to-reverse decisions and rejected alternatives live in `ADRS.md` (linked from `AGENTS.md`), not buried in setup guides.
- **Small `AGENTS.md`:** contains only pointers to other files and rules that apply to every task. Review-time rules live in `STANDARDS.md`, and lines that do not change behavior are deleted.
- **No mechanical rules in prose:** rules that architecture, types, a linter, a CI check, or a test can enforce have been handed to [`improve-codebase-guardrails`](../improve-codebase-guardrails/SKILL.md) and deleted from prose.
- **Accurate claims and matching vocabulary:** every claim matches the current code, and code names (variables, functions, files) match `GLOSSARY.md` with one name per concept and no synonym drift across modules.
- **Self-documenting code and clean comments:** keep comments only for public API contracts, 1-line external, business, or design-constraint explanations (linked to `ADRS.md`, `SPEC.md`, or an external source; keep full rationale in docs), and line-scoped lint or type suppressions with a reason. Simplify confusing code we own instead of explaining it, and delete comments that are:
  - narration or restatements of the code
  - change history or PR and chat references
  - commented-out code
  - unlinked TODOs
  - stale descriptions that contradict the code

## Choose the mode

Pick the mode that matches the request:

### Targeted edit

Use this when adding or updating a specific doc, trimming `AGENTS.md`, or deciding whether a design or product decision is worth recording.

1. Check the relevant doc and neighboring docs so the fact lives in one place without duplicating or contradicting existing files.
2. Apply [Record the "no"s](#record-the-nos) before adding a decision, and [Drain prose up the stack](#drain-prose-up-the-stack) before adding a new rule.
3. Keep `AGENTS.md` updated with a short pointer if you add a top-level file like `ADRS.md` or `SPEC.md`.

### Full docs audit

Use this when asked to audit or reorganize a repo's documentation.

1. Inventory all repo docs, agent instruction files, and project skills, then sample core code modules for comment quality and terminology consistency. Grade everything against the **Docs checklist**.
2. Report:
   - What passes and what is missing or overlapping across the file conventions.
   - Stale or code-contradicted claims to fix or delete.
   - Prose rules that belong in automated checks via [`improve-codebase-guardrails`](../improve-codebase-guardrails/SKILL.md).
   - High-impact design constraints worth moving from setup docs or chat history into `ADRS.md`.
   - Terminology drift between code and `GLOSSARY.md` (such as multiple names for one domain concept), plus noisy, stale, or missing public API comments.
3. Recommend the highest-leverage cleanup first and confirm with the user before rewriting files. Keep code renames and comment sweeps in their own focused commit or PR, and check external contracts (public APIs, wire formats, database columns) before renaming identifiers (see [Breakage lives where grep stops](../core-principles/SKILL.md#breakage-lives-where-grep-stops)).

## Record the "no"s

Record a decision in `ADRS.md` (or the repo's existing ADR directory) only when all three hold:
- **Hard to reverse:** changing course later costs real effort.
- **Surprising:** a reader would ask why it was built this way.
- **A real trade-off:** there were genuine alternatives.

Rejected alternatives are the most valuable part because they stop the next human or agent from re-proposing them. Keep each entry to one or two sentences covering the decision, the reason, and what was rejected.

## Drain prose up the stack

Prose is the weakest guardrail because nothing fails when someone ignores it. When auditing repo docs, instruction files, or project skills, test each rule against [Hierarchy of constraints](../improve-codebase-guardrails/SKILL.md#hierarchy-of-constraints):
- If architecture, types, a linter, a CI check, or a test can enforce the rule, hand it to [`improve-codebase-guardrails`](../improve-codebase-guardrails/SKILL.md).
- Delete the prose rule in the same change once the automated check lands.
- Keep prose only for intent, rejected trade-offs, and judgment calls that no check can make.
