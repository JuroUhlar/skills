---
name: exp-comment-audit
description: Use when the user invokes exp-comment-audit to strip comment slop, verify keep-list exceptions, and flag workaround comments or suppressions for refactoring.
disable-model-invocation: true
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/no-comments
    - https://github.com/bendrucker/claude/tree/main/plugins/comments
---

# Comment audit

Default-delete comments that do not earn their place, trim AI voice from valid comments without losing facts, and turn workaround comments and unsafe suppressions into refactor or guardrail targets.

## Scope

- Default to the current branch diff against its base (`main` or `master`) plus uncommitted changes.
- When the user passes paths or asks for a repo sweep, audit all tracked source files in that scope and skip generated, vendored, and lockfiles.
- For a large diff you wrote yourself, run a fresh read-only `thinker` subagent to classify comments first so you do not rationalize your own prose.

## Keep list

Only four comment kinds survive:

- **Public API contracts:** doc comments on exported functions, types, or packages (`/** */`, godoc, docstrings) that specify caller behavior, parameters, or guarantees.
- **External, business, or design constraints:** a 1-line explanation of a non-obvious vendor, platform, protocol, business, or legal rule, or a 1-line pointer to `ADRS.md` or `SPEC.md` at a surprising spot a contributor would otherwise undo. Link to the doc, ticket, or external source when one exists.
- **Legal and tool directives:** license headers, shebangs, and formatting directives (`prettier-ignore`).
- **Pedantic lint suppressions:** single-line suppressions with a short reason when the rule is style-only or genuinely faulty.

Everything else is slop: restating code, change narration, section banners, PR or chat references, commented-out code, and unlinked TODOs.

## Workflow

### 1. Verify scary claims before judging

- Never keep or delete `IMPORTANT`, `do not remove`, `workaround`, `hack`, or `too risky` comments on sight.
- Trace the named symbol, its callers, and git history (`git log -S` or `git log -L`) to check whether the claimed constraint is still live on a real path.
- If proven live and backed by an external, business, or recorded design constraint, keep or trim it (adding a link if missing). If stale, refuted, or an avoidable quirk in our own code, delete or flag it.

### 2. Classify every comment

Assign each comment one action:

- **`keep`:** matches the keep list and states the fact plainly.
- **`trim`:** carries a valid keep-list fact wrapped in verbose or AI voice. Rewrite shorter while preserving the exact fact and any required doc-comment lead (such as Go's identifier prefix). If a comment is a multi-line design or product rationale, flag moving the full decision into `ADRS.md` or `SPEC.md` (per [`improve-codebase-docs#record-the-nos`](../improve-codebase-docs/SKILL.md#record-the-nos)) and leave at most a 1-line pointer at the surprising call site.
- **`delete`:** no keep-list exception applies.
- **`flag` (leave application code untouched for now):**
  - **Our-code surprise or workaround:** a comment explaining a quirk in code we own. Flag the exact symbol to rename, extract, or type away per [`core-principles#shape-of-the-code`](../core-principles/SKILL.md#shape-of-the-code) instead of polishing the comment.
  - **Correctness or safety suppression:** `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `noqa`, `nolint`, or `as any` silencing a real bug or type check. Flag the symbol to fix the underlying type or logic.
  - **Prose-enforced constraint:** comments such as `do not remove`, `must stay in sync`, or `keep in this order`. Propose the cheapest check (type, test, or lint rule) per [`improve-codebase-guardrails#hierarchy-of-constraints`](../improve-codebase-guardrails/SKILL.md#hierarchy-of-constraints) so the constraint is enforced and the comment can be deleted.

### 3. Apply comment edits and verify

- Apply only verified `delete` and `trim` comment edits (skip edits if the user asked for a report-only dry run). Never change application logic during the audit pass.
- Run the repo's typecheck, linter, and relevant tests after editing to confirm removing a doc comment or directive did not break the build.
- Wait for the user to choose which `flag` items to refactor or encode before editing production code.

## Report

- **Summary:** scope audited and counts (`deleted`, `trimmed`, `kept`, `flagged`).
- **Flagged refactor targets:** `file:line`, symbol, why the workaround or suppression exists, and the smallest fix.
- **Encodable constraints:** `file:line`, claimed constraint, and the proposed type, test, or lint check.
- **Verification:** command run and result.
