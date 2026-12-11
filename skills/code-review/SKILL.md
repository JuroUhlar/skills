---
name: code-review
description: Use when asked to review a PR, branch diff, or local changes, or before merging or handing off your own work.
metadata:
  inspiration:
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/code-review
    - https://github.com/obra/superpowers/tree/main/skills/requesting-code-review
    - https://github.com/cursor/plugins/tree/main/pstack/skills/interrogate
---

# Code review

Find the bugs and design problems that matter most. Report a few solid findings instead of a long list of weak ones. Returning no findings is fine when you state what you checked and what you could not verify.

## Setup

1. **Diff range:**
   - **PR:** pass the requested `<pr>` to every `gh` command. Fetch the PR's base branch from `origin` and diff `origin/<base>...<head>` (the PR's current head commit) in a clean checkout (use a detached worktree if `HEAD` differs or has local edits).
   - **Branch:** use the ref the user gave you (or `main`/`master`); when it is a branch on `origin`, fetch it and diff `origin/<base>...HEAD`, otherwise diff `<ref>...HEAD`.
   - **Uncommitted:** diff both `git diff` and `git diff --staged`.
   - Confirm the diff is non-empty, read the commit log, and skip lockfiles.
2. **Goal of the change:** write a short summary of what this change is trying to do, using the first source you find in this order:
   - What the user told you.
   - The PR description or linked issue.
   - A spec under `docs/`, `specs/`, or `.scratch/`.
   - Commit messages (note that commit messages are a weak source).
   - If none exist, ask once. If there is still no goal, skip the goal check under **Intent and tests** and still review the tests.
   - Focus on how well the change achieves its goal rather than product taste. Only question whether the change should be built at all when you have concrete evidence (see [Combine findings](#combine-findings)).
3. **Repo standards:** read repo guidelines (`STANDARDS.md`, `ADRS.md`, `SPEC.md`, `CONTRIBUTING.md`, `AGENTS.md`, or linter rules). When they disagree with this skill, follow the repo guidelines.
4. **High-risk areas:** high-risk areas need stronger proof before you approve. Check whether the change touches any of these:
   - Authentication, secrets, or encryption
   - Payments or untrusted input
   - Concurrent code or caching
   - Database writes or migrations
   - Public APIs or performance-sensitive code
5. **Prior discussion (for PRs):** read the PR description, top-level comments, review summaries, and every inline comment thread, including resolved and outdated threads and their replies. Reuse the same `<pr>` identifier with `gh pr view <pr> --comments`, `gh api --paginate repos/<owner>/<repo>/pulls/<number>/comments`, and the GraphQL `reviewThreads` query for `isResolved` and `isOutdated`. Decisions to leave something for later often live in top-level comments.
6. **Announce your review mode** before reading the diff, sized from the same diff command(s) with `--stat`:
   `Mode: three sub-agents | one sub-agent | direct (<reason>); High-risk areas: <areas or none>`.

## How to run the review

Pick the mode based on size, risk, and who wrote the change:
- **Large or risky change:** run three parallel `thinker` sub-agents (**Intent and tests**, **Design and standards**, and **Production and security**), whether you or someone else wrote it.
  - A change counts as large if it changes more than about 300 non-test lines, is hard to undo in production (such as a database migration or public API change), or touches any high-risk area. If you are unsure, treat it as large.
  - In the main thread, skip reading the diff beforehand. Let each sub-agent review its own area independently, then combine their reports at the end.
- **Small change you wrote:** send one fresh `thinker` sub-agent across all three review areas so you are not grading your own reasoning.
- **Small change someone else wrote:** review it directly in the main thread without sub-agents.
- BAD: "The diff is mostly tests, so I will review it myself" on a change that touches database writes.

Rules for every sub-agent brief:
- Pass only what the sub-agent needs: the goal summary, the checkout path when using a detached worktree, the exact `git diff` command, the commit list, the **What makes a good finding** rules, and its review area instructions. Never pass your prior chat history.
- Sub-agents are read-only. They must not edit files, stage changes, switch branches, or start more sub-agents. If they need to inspect another commit, they should use a separate worktree.
- Tell each sub-agent to run the diff command itself, read the code that calls or is called by the changed code, follow those **What makes a good finding** rules, and keep its report under 400 words.

For PRs, assume CI already ran the tests and linter. Do not run the full test suite or linter unless asked, except for small targeted checks in **Prove it**.

## What makes a good finding

- Lead with the user or system impact in one sentence, and keep each finding under about 4 lines. Include the file and line, what breaks, why it matters, and the exact code path that triggers the bug (not guesses like "this could be null").
- Report only bugs that can actually happen. Trace where inputs come from, and drop a finding if earlier code already guards against it. Flag real defects, not "I would have written it differently".
- Call out genuine strengths in their own section with `file:line` references. Never restate what the diff does, comment on code you did not read, or say "looks good" without checking.
- Simple code is not a defect just because it lacks an abstraction. Flag wrong comments or outdated docs when code evidence proves them wrong.

## Review areas

### Intent and tests

- **Goal and requirements:** flag missing or half-built requirements, extra changes nobody asked for, or behavior that does not match the goal. Quote the spec or goal. Where the spec is silent, reasonable user expectations count as requirements. End with a **Declined to judge** list for behaviors you set aside as outside the goal, with one line and a reason each.
- **Tests** (sole owner of test review, per [`tdd#anti-patterns`](../tdd/SKILL.md#anti-patterns) and [`tdd#when-a-test-isnt-worth-it`](../tdd/SKILL.md#when-a-test-isnt-worth-it)):
  - **Missing tests:** new public behavior, bug fixes, or risky code paths with no test proving they work. Skip simple wiring code or cases where setting up a test costs more than it is worth and another check fits better.
  - **Useless tests to delete:** tests that only check mocks or framework behavior, or that would still pass if the production code broke.
  - **Weak or brittle tests:**
    - Tests that check side effects (such as a file timestamp) instead of the real output.
    - Tests that recompute the expected answer the same way the production code does.
    - Tests that break on internal refactors even when behavior stays the same.
    - Tests that mirror lines of code instead of testing behavior.
    - Tests written only for one chat example instead of the general rule.

### Design and standards

Check repo standards first (citing the file and rule), then design quality per [`core-principles#shape-of-the-code`](../core-principles/SKILL.md#shape-of-the-code). Skip anything the linter or formatter already checks.

- **Ways to remove complexity** (flag complexity added by this change; put pre-existing design debt outside the goal under **Follow-ups**):
  - `if`/`else` branches bolted on instead of fitting the feature into the data model.
  - Logic placed in the wrong architectural layer or module.
  - Type casts or silent fallbacks that hide unclear rules.
  - Old internal APIs kept alive when nothing outside the repo uses them.
  - Files pushed past roughly 1,000 lines.
- **Code smells (Fowler, *Refactoring* ch. 3):**
  - **Mysterious name:** you have to read the implementation to know what it does.
  - **Duplicated code:** the same logic repeated in more than one place.
  - **Feature envy:** a function mostly reads and works on another object's data.
  - **Data clumps:** the same group of values passed around together instead of grouped in one type.
  - **Primitive obsession:** raw strings or numbers used where a small domain type would prevent mistakes.
  - **Repeated switches:** the same branching logic repeated across files.
  - **Shotgun surgery:** one small change forces edits across many files.
  - **Divergent change:** one module changes for many unrelated reasons.
  - **Speculative generality:** hooks or options added for future cases that do not exist yet.
  - **Message chains:** long chains like `a.b().c().d()` digging deep through objects.
  - **Middle man:** a wrapper that only delegates everything to another object.
  - **Refused bequest:** a subclass that ignores or overrides most of what it inherits.
- **Comments:** keep only public API docs, 1-line external, business, or design-constraint explanations (linked to an ADR, spec, or source), and single-line lint or type overrides that state why. Flag comments that:
  - Restate what the code already says.
  - Describe edit history or reference PRs or chats.
  - Comment out old code.
  - Leave TODOs without a linked issue.

### Production and security

Focus only on bugs and risks that can hurt users in production. Skip style, naming, code smells, and missing requirements.

1. **Regressions:** trace the full path from input through validation, authentication, processing, saving data, and returning output. Look for edge cases, unintended behavior changes, and broken assumptions.
2. **Real cause versus symptom:** flag patches that hide the real problem:
   - Guard checks that mask bad state.
   - Retries that paper over a broken contract.
3. **Reliability and security** per [`core-principles#failure-modes-and-boundaries`](../core-principles/SKILL.md#failure-modes-and-boundaries):
   - Retries that are safe to run twice (idempotent), and real locks or separate targets for concurrent writes.
   - Failed checks that deny access instead of letting requests through, and timeouts plus size limits on external calls.
   - Untrusted input traced to where it is used (queries, shell commands, HTML, or file paths), and secrets kept out of logs and errors.
   - Crashes that do not leave half-written data, handled race conditions and stale caches, and database migrations that can be rolled back safely.
4. **Missing related updates:** when the change updates behavior or data shapes, check whether matching updates were made to:
   - Types, schemas, and validation
   - Metrics and database migrations
   - API clients and servers

## Combine findings

As the lead reviewer, you hold context the sub-agents do not (constraints, earlier attempts, what a follow-up PR handles). Filter their reports and decide what to keep. Never just paste their outputs together.

- **Check whether this should be built at all:** if concrete evidence shows the repo or platform already solves the problem, a core assumption is false, or a small constraint removes the need for the change, put that at the top under **Summary** and **Open questions** instead of burying it in line comments.
- **Verify before reporting:** try to prove every P0 and P1 finding before keeping it (see [Prove it](#prove-it)), and re-trace P2 and P3 findings in the code.
- **Cut noise:** always keep real security and correctness bugs, even when they are awkward to raise. Drop patterns that already match the rest of the repo, issues in untouched code, tests for trivial UI or glue wiring, and speculative guards unless you trace actual downstream impact.
- **Merge duplicates:** combine overlapping findings across review areas into one item at the highest severity, framed around production impact if it is a real bug, and tag every area that caught it (for example `[production, intent]`). If more than about 5 blocking findings remain, filter harder so only true blockers stay.

### Stay inside the change's goal

Judge the change against its goal from Setup step 2, not against an ideal codebase. Put findings whose fix expands the scope (new features, unrelated refactors, hardening untouched code) under **Follow-ups**, never as blockers.
- BAD: "Request changes: also add retries to the other three API clients" on a PR fixing one client's timeout.
- GOOD: review the timeout fix, and note under **Follow-ups** that the other three clients have the same gap.

### Check prior discussion

Compare every finding against the PR discussion from Setup step 5 and link the relevant thread:
- Drop the finding if it is already fixed, or if the team explicitly agreed to accept or defer it. Only re-raise a deferred issue when you have new evidence showing the trade-off is wrong, and state why.
- Mark issues that already have an open thread as existing.
- If a comment points to a follow-up PR, read that PR's code instead of assuming it fixes the problem.
- If you could not read all prior discussion, say so under **Process**.

## Prove it

Try to prove every P0 and P1 finding with [`verify-with-proof`](../verify-with-proof/SKILL.md) by default:
- Run the smallest check that fails when the bug is present (a failing test, a short script, or a real request) so you see the bug happen on the change, and see it pass on the base commit for regressions. Run it in a separate worktree or temp directory without modifying the reviewed checkout or committing the check.
- If your check cannot reproduce the bug, drop the finding or lower its severity.
- Skipping proof requires a concrete blocker (such as needing production data, a real third-party account, or new infrastructure). Mark skipped findings `unproven: <reason>` and include the traced code path. Tracing the code, not starting a local service or Docker, or not checking if a CLI is installed are not valid reasons to skip.
- Prove any suggested fix the same way before handing it off or posting review comments. Attach the command and redacted output so the author can re-run it.

## Severity

- **P0:** likely production outage, data loss, or security bug (rare).
- **P1:** realistic bug that should be fixed before merge.
- **P2:** worthwhile improvement, not blocking.
- **P3:** minor polish or follow-up.

Default to P1 or P2. Code smells are P2 or P3 unless they cause a real bug.

## Output

Omit `Strengths`, `Follow-ups`, `Dismissed`, `Declined to judge`, and `Open questions` when empty.

0. **Process:** review mode and reason, which sub-agents ran, how many findings were proven versus unproven, and any skipped steps with why.
1. **Strengths:** brief, specific callouts with `file:line`.
2. **Findings (P0 to P3):** `#<number> P<severity>: <title> [<areas>]`, location (file, line, symbol), impact, fix direction, and `Proof: proven (command and output)` or `Proof: unproven (<reason>)`. P2 and P3 findings may use `Proof: traced`.
3. **Follow-ups:** out-of-scope improvements, one line each, non-blocking.
4. **Dismissed:** dropped findings with one line and reason each (including items dropped because of prior discussion) so the user can override.
5. **Declined to judge and Open questions:** behaviors left out under Intent and tests, plus blockers or ambiguities only.
6. **Summary:** one paragraph with the verdict (`approve`, `approve with follow-ups`, or `request changes`), final finding counts for each review area after merging duplicates, and residual risks or unverified assumptions when there are no findings.

## Acting on findings (self-review)

Do not overcook a diff by looping abstract reviews or accepting every suggestion blindly:

- **Cap self-review at one full pass.** After fixing accepted findings, re-check only the lines you changed instead of running another full review from scratch.
- **Judge every finding against the goal.** Fix real defects and clear improvements inside the goal; reject suggestions that contradict the goal, churn working code for taste, or add speculative abstractions (state why); defer valid out-of-scope ideas to follow-ups instead of expanding the diff.

## Next

- When reviewing someone else's PR, offer to stage the findings the user picks with [`pr-comments`](../pr-comments/SKILL.md). Never post comments automatically.
- When reviewing your own changes, offer to commit with [`commit-rules`](../commit-rules/SKILL.md) or open a draft PR with [`stage-pr`](../stage-pr/SKILL.md).
