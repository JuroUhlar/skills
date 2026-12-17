---
name: pmode
description: Load this first, before reading or searching code, when a conversation opens with a multi-step engineering task, such as building a feature ("I want to add X"), fixing a reported bug or ticket end to end, refactoring a module, writing or reviewing a design doc or RFC, or gardening a codebase. Skip for single-job requests that have their own skill (reviewing a PR or diff, diagnosing a CI failure or error, rewriting a test, committing, opening a PR, or writing ordinary prose), questions, and trivial edits. Also use when the user invokes pmode.
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/poteto-mode
---

# Poteto mode

Match a multi-step engineering task to one playbook, then run its skills in order.

## Start

1. If the user linked an issue, ticket, or PR, read it first, including comments. Otherwise pick the playbook before searching the codebase.
2. Pick one playbook and state it in one line before starting the work (for example, `"Playbook: bug fix, because CSV export throws on empty input."`). If no playbook fits, name the closest one, explain what does not fit, and confirm a short step list with the user.
3. Ask once, in one message, for missing details you cannot look up yourself (skip anything already stated):
   - What counts as done (target environments and required reviewers).
   - Where local checkouts of involved dependencies or services live, so you read their source instead of guessing.
   - Up-front calls (whether to commit or push, open or reuse a PR, and which checks the user will run).
4. Copy the playbook's steps into your todo list. Record any skipped step as `skip: <reason>`.
5. When you will push the work, rename the branch now per [`commit-rules#branch-naming-conventions`](../commit-rules/SKILL.md#branch-naming-conventions) instead of waiting until the first push.

## Pacing and AFK mode

- **Pause at decision gates:** wait for user confirmation after alignment (`grill-me`), after writing a spec or ticket list (`to-spec`, `to-tickets`), before a large refactor plan, and before irreversible actions (pushing, deploying, or opening a PR).
- **Flow through execution:** once the direction is confirmed, run build, verification, and self-review steps back to back without asking permission between each one. Follow the playbook's order instead of a skill's own `Next` section.
- **AFK mode:** when the user says they are stepping away or asks you to run unattended, load [`orchestrator`](../orchestrator/SKILL.md). Ask once up front for every product call, credential, or boundary they want (such as stopping at local commits versus opening a draft PR), then run the playbook without pausing between phases. Log any ruling you make yourself so they can audit it later.

## Load each step's skill

Load each skill with the skill tool. Some skills are manual-only, so when the skill tool refuses one, read the linked `SKILL.md` directly and follow it.

## Playbooks

### Bug fix

Something is broken, failing, or slow, and the goal is to ship a fix.

1. Run [`diagnose-bug`](../diagnose-bug/SKILL.md) through its fix phase, writing the regression test per [`tdd`](../tdd/SKILL.md).
2. Run [`verify-with-proof`](../verify-with-proof/SKILL.md) to prove the symptom is gone on the running build.
3. Trim dead weight from the full diff with [`simplify-code`](../simplify-code/SKILL.md) (skip on tiny single-file diffs).
4. Run [`code-review`](../code-review/SKILL.md) on your own diff.
5. Finish with [`commit-rules`](../commit-rules/SKILL.md).

### Feature

New or changed behavior with unclear requirements, a new interface, or more than one reasonable design.

1. Run [`grill-me`](../grill-me/SKILL.md) until the user confirms a shared understanding. *(Decision gate)*
2. Write the spec with [`to-spec`](../to-spec/SKILL.md). *(Decision gate)*
3. Split the spec with [`to-tickets`](../to-tickets/SKILL.md) only if it does not fit one session. *(Decision gate)*
4. For open-ended UI pieces, explore divergent options with [`prototype-ui`](../prototype-ui/SKILL.md) before committing to one implementation, then stress-test the promoted UI with [`break-ui`](../break-ui/SKILL.md). *(Decision gate)*
5. Build at the spec's interfaces with [`tdd`](../tdd/SKILL.md), one ticket at a time.
6. Prove each behavior in the spec with [`verify-with-proof`](../verify-with-proof/SKILL.md).
7. Trim dead weight from the full diff with [`simplify-code`](../simplify-code/SKILL.md) (skip on tiny single-file diffs).
8. Review your own diff with [`code-review`](../code-review/SKILL.md).
9. Finish with [`commit-rules`](../commit-rules/SKILL.md).

### Refactor

Restructure existing code without changing external behavior.

1. Pin current behavior before moving code, using existing tests, new tests per [`tdd`](../tdd/SKILL.md), or a baseline check per [`verify-with-proof`](../verify-with-proof/SKILL.md).
2. Plan the target structure with [`core-principles`](../core-principles/SKILL.md) and [`improve-codebase-architecture`](../improve-codebase-architecture/SKILL.md). *(Decision gate for large restructures)*
3. Refactor in small green steps so each commit stays working.
4. Prove behavior is unchanged with [`verify-with-proof`](../verify-with-proof/SKILL.md).
5. Trim dead weight from the full diff with [`simplify-code`](../simplify-code/SKILL.md) (skip on tiny single-file diffs).
6. Review your own diff with [`code-review`](../code-review/SKILL.md).
7. Finish with [`commit-rules`](../commit-rules/SKILL.md).

### Design doc or RFC

Think through and write or review a technical design doc, RFC, or PRD. Ordinary docs and memos go straight to [`write-well`](../write-well/SKILL.md).

**Create:**
1. Run [`grill-me`](../grill-me/SKILL.md) to settle open choices and trade-offs. *(Decision gate)*
2. Draft the document with [`write-well`](../write-well/SKILL.md), using [`to-spec`](../to-spec/SKILL.md) for interfaces and observable behavior and [`core-principles`](../core-principles/SKILL.md) for architecture choices.
3. Optionally ask [`council`](../council/SKILL.md) for an independent second opinion on high-stakes trade-offs, or publish to Notion with [`edit-notion-page`](../edit-notion-page/SKILL.md) if asked.

**Review:**
1. Check the design against [`core-principles`](../core-principles/SKILL.md) for missing failure modes, unclear boundaries, and unnecessary complexity.
2. Check clarity and concrete claims with [`write-well`](../write-well/SKILL.md).
3. Optionally run [`council`](../council/SKILL.md) to challenge assumptions from another model.

### Gardening

Improve the codebase itself rather than one user-facing behavior. Push fixes as high up the trust stack as they fit so human review stays a sensor rather than a recurring gate:

1. **Architecture and types:** simplify module boundaries and make invalid states unrepresentable with [`improve-codebase-architecture`](../improve-codebase-architecture/SKILL.md).
2. **Static analysis, CI, and tests:** catch mistakes automatically with linters, strict flags, diff checks, and tests via [`improve-codebase-guardrails`](../improve-codebase-guardrails/SKILL.md), or add end-to-end verification with [`create-verification-skill`](../create-verification-skill/SKILL.md).
3. **Prose and docs:** keep repo docs and agent instructions accurate and minimal with [`improve-codebase-docs`](../improve-codebase-docs/SKILL.md), moving any enforceable rule up to layers 1 or 2.

For repos with public ingress, customer-deployed code, or tenant boundaries, also document and verify threat models and security invariants with [`security-model`](../security-model/SKILL.md).

## Throughout

- Design and refactor decisions: [`core-principles`](../core-principles/SKILL.md).
- Longer prose and docs: [`write-well`](../write-well/SKILL.md).
- Long, parallel, or unattended work: [`orchestrator`](../orchestrator/SKILL.md).
- Rough prompt that needs deeper framing before starting: [`reframe`](../reframe/SKILL.md).
- Independent second opinion on a hard call: [`council`](../council/SKILL.md).
- Visual summaries and walkthroughs: [`show-me`](../show-me/SKILL.md) and [`explain-diff`](../explain-diff/SKILL.md).
- UI exploration and worst-case layout stress testing: [`prototype-ui`](../prototype-ui/SKILL.md) and [`break-ui`](../break-ui/SKILL.md).
- Iterative measured performance optimization: [`hill-climb`](../hill-climb/SKILL.md).
- Opening or updating a PR (only when the user asks): [`stage-pr`](../stage-pr/SKILL.md), [`visual-pr-description`](../visual-pr-description/SKILL.md), and [`pr-comments`](../pr-comments/SKILL.md).
- Trimming a diff after a pivot or before human review: [`simplify-code`](../simplify-code/SKILL.md).
- Pausing mid-task or wrapping up a session: [`handoff`](../handoff/SKILL.md) to pass state to a new session, or [`reflect`](../reflect/SKILL.md) to capture durable lessons.
