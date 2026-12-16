---
name: orchestrator
description: Load this first, before reading files or spawning agents, when the user asks you to work autonomously while they are away ("I'm going to bed", "keep working on your own"), coordinate parallel subagents across independent tasks, or resume after context compaction.
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack
    - https://github.com/obra/superpowers
    - https://github.com/mattpocock/skills
---

# Orchestrator

The main thread decides and integrates. Delegates and scripts do the bulk work.

## Context and compaction

- **Guard the context window:** send bulk reads, broad searches, and verbose output (logs, test runs, builds) to subagents so the main thread keeps conclusions, not dumps.
- **Trust the record after compaction:** trust git log, ledgers, and files over memory; re-read the original brief before continuing.
- **Mark assumptions:** label guesses `Assumption: ...` because notes get read later as facts.

## Decisions and autonomy

- **Proceed on reversible work, confirm before irreversible actions:** push, deploy, send, delete, or security-relevant actions require confirmation first; otherwise execute and present the result.
- **Ask before the user leaves:** when the user says they are leaving, ask once up front for everything only they can provide (repro environment, credentials, product calls), then run.
- **Rulings, not stalls:** resolve ambiguities yourself and log each one so the user can audit: `Ruling: <what>. Why: <why>. Cost if wrong: <cost>.`

## Delegation

- **Check before relaying:** treat a delegate's claim as a lead, not a finding, per [`verify-with-proof`](../verify-with-proof/SKILL.md#delegation).
- **Prefer a talkable thread:** delegate into an independent thread you can read and message mid-task (using harness thread/task tools), falling back to a resumable subagent; use fire-and-forget only for short tasks with no expected questions.
- **Brief with links:** pass file paths, URLs, and commit SHAs instead of summaries. Give each delegate one skill/recipe, a concrete check that proves done, and explicit do-not-touch fences. Widen scope only for a named risk.
- **Cheapen mechanics, never judgment:** pick subagent type by job:
  - `thinker` (Opus): review, diagnosis, plans, deciding how to address review comments.
  - `fixer` (Sonnet): changes a brief already specifies, staging PRs, CI babysitting.
  - `clerk` (Haiku): mechanical text and data work.
  - `Explore` (Haiku): read-only code search.
  - `general-purpose`: only when none fits.
- **Script repetitive edits:** write a script or codemod instead of hand-editing or fanning out N agents.

## Fan-out and synthesis

Skip fan-out when a few files or one query settle the question.

- **Pre-scout when walking in cold:** when you do not yet know the right angles, run a few quick `Explore` scouts to map the terrain before assigning disjoint tracks.
- **Keep tracks disjoint and off the main context:** assign non-overlapping angles, and have each subagent save its raw report to a scratch file and return only the path plus a 3-line summary.
- **Run one whole-report synthesis pass:** pass every report whole, without pre-filtering or summarizing, into one `thinker` subagent so it catches contradictions and spot-checks high-impact claims against real files.
- **Test load-bearing guesses with spikes:** when synthesis exposes risky fixes, performance claims, or open hypotheses, run targeted verification spikes or benchmarks and revise once if measurements contradict the conclusion.

## Loops and parallel work

- **A retry must change something:** change context, capability, or task size; rerunning the same prompt is not a retry.
- **Narrow and cap fix loops:** each pass must shrink the failure set; set a pass limit up front and stop to report when hit.
- **Fresh base:** fetch the default branch and base each worktree on the remote copy so delegates do not inherit stale local `main`.
- **Worktrees delay collisions:** separate worktrees still clash on shared names, migrations, ports, and generated files at merge time; rename shared targets up front or run sequentially.
