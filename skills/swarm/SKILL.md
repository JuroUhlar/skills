---
name: swarm
description: Use when the user invokes swarm.
disable-model-invocation: true
metadata:
  inspiration:
    - https://skills.kitlangton.com/skills/swarm/SKILL.md
---

# Swarm

Spend cheap parallel compute for breadth across **disjoint** angles, then one strong synthesis pass for truth. Run the pipeline inside a single OpenCode Code Mode `execute` script using `agent()` and `llm()` (see `codemode-agents`) so intermediate worker dumps stay on disk instead of bloating the main session.

If `agent()` and `llm()` are not available in this session, say so and use [`orchestrator#fan-out-and-synthesis`](../orchestrator/SKILL.md#fan-out-and-synthesis) instead.

## Models

Omitting `model` inherits the session model, and `llm()` defaults to a `#low` variant. Look up available IDs and variants with `tools.opencode.models` and set `model` explicitly:

- **Cheap breadth workers (Stages 0, 1, 3):** pick a fast, cheap model such as `github-copilot/claude-haiku-5.5#medium` or `deepseek/deepseek-flash#high`
- **Strong synthesis (Stage 2):** pick a frontier model at `#high` (for example the session's frontier model with `#high`).

## Pipeline (Stage 0 and Stage 3 are optional; **never skip Stage 2**)

1. **Stage 0, optional pre-scout (walking in cold):** When you don't yet know what the real tracks are, run 3 to 5 quick `agent()` scouts with `agent: "explore"` and an explicit cheap `model` to map the terrain, then call `llm({ schema })` to produce the concrete list of disjoint tracks for Stage 1.
2. **Stage 1, parallel deep swarm (`0` to `30` workers):** Scale worker count to real unknowns (skip the swarm when a few files or one query settle it). Launch `Promise.allSettled` of `agent()` workers with `agent: "explore"` (for read-only) and an explicit cheap `model` across non-overlapping lenses: prior art and postmortems, primary source and specs, correctness and edge cases, simplify / delete half, API and boundaries, adversarial / negative search, live data and economics, physical floor, hot-path perf and UX torture, or 1 to 2 wildcards. Write every raw report to a temp scratch folder outside the repo (for example `/tmp/swarm-<slug>/worker-<name>.md`).
3. **Stage 2, one whole-report strong pass:** Feed all raw worker reports straight into one `agent()` call with an explicit strong `model` inside the same script without summarizing or pre-filtering them. Use `agent()` rather than `llm()` so it has file tools to spot-check high-impact fast-worker claims against real files and numbers, and emit the synthesis (plus, when relevant, a structured list of open hypotheses or spikes to test via `schema`).
4. **Stage 3, optional post-review verification / prototype / profile swarm:** When Stage 2 surfaces load-bearing guesses, risky fixes, or performance claims, fan out another parallel `agent()` swarm on an explicit cheap `model` to run spikes, prototypes, benchmarks, or profiles against the real system. If measurements contradict the synthesis, feed the results back to the strong `agent()` once to revise. Stop as soon as nothing real turns up.

## Rules

- **Keep worker outputs compact:** Concrete numbers, `file:line` or URLs, and contradictions up front; leave raw dumps in the scratch folder.
- **Handle partial failures and rate limits:** Use `Promise.allSettled` so one failure never drops the batch. Batch large swarms if needed; after any usage or rate limit, OpenCode stops starting new calls.
- **Never pre-filter for the strong pass:** Pass the complete worker outputs so the synthesis catches contradictions.
- **Never report unverified fast-worker claims:** Even for a 1-worker lookup or scorecard, never echo a fast worker's numbers, quotes, or comparisons straight to the user without gating them through the strong pass or verifying the raw source files yourself.
