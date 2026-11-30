---
name: hill-climb
description: Use when asked to optimize performance iteratively ("hill-climb this", "make X faster", "cut startup time", "reduce memory or bundle size", "speed up CI") through repeated measured changes, or when resuming an optimization climb from its notes file.
metadata:
  inspiration:
    - https://github.com/bendrucker/claude/tree/main/plugins/performance/skills/hill-climb
    - https://github.com/bendrucker/claude/tree/main/plugins/performance/skills/benchmark
---

# Hill climb

Improve a measurable target (speed, cold start, memory, bundle size, or CI duration) through disciplined, hypothesis-driven iterations. Every accepted change must prove a real gain over noise, pass correctness guards without regressions, and hold outside the tuning fixture. Keep one resumable log (`CLIMB.md` beside the benchmark, or `tmp/climb.md`) so later sessions never repeat dead ends.

If a climb log already exists, read it first and resume from where it stopped.

## 1. Frame the climb

Before editing code, settle these four essentials with the user (skip anything already stated) and record them in the climb log:

- **Metric and exact scenario:** the exact number and situation users wait for ("gzipped consumer bundle size of `@acme/sdk`", "Lambda cold-start p95", or "wall time of CI PR checks on a warm cache", not "make it faster").
- **Correctness guard:** the exact output, test suite, exports, or invariants (rules that must always hold) that must not regress. Only the user can relax a guard.
- **Stop target (ceiling) and budget:** the value where further gains stop mattering, and how many iterations or how much time to spend.
- **Scope and holdout inputs:** which changes are allowed (code, config, dependencies, parallelism, caching) and, when the workload varies across inputs, two input sets: `dev` inputs used during tuning and separate unseen `holdout` inputs set aside until the end. Holdout inputs catch overfitting (for example, a fast path tuned to a small fixture that slows down real workloads). If there is only one fixed target (such as one repo's CI pipeline or one SDK bundle), note that there is no separate holdout.

## 2. Establish a trustworthy baseline and breakdown

Match the measurement rigor to the metric. Load [`references/measurement.md`](references/measurement.md) for workload-specific rules (deterministic bundle/count metrics, local CPU/memory timing, serverless cold starts, and CI critical paths).

1. **Verify the measurement matches reality:** measure the real build, cache state, and endpoint users experience, not a debug build or synthetic shortcut.
2. **Know your noise floor:**
   - **Deterministic metrics** (bundle size, byte counts, query counts): repeated runs match exactly; skip noise-floor ceremony and require exact before/after diffs.
   - **Noisy metrics** (wall time, cold starts, CI runs): verify runs do not leak state between trials, interleave base and candidate runs where possible, and run an **A/A baseline** (compare unchanged code against itself across multiple runs) to measure the noise floor before trusting any delta.
3. **Break down where the cost goes:** rank the biggest contributors using the right lens for the workload (bundle treemap, CPU/memory profiler, cold-start trace, or CI critical-path timeline). Never guess hotspots blind.
4. **Checkpoint:** show the user the baseline numbers, noise floor (if noisy), top contributors, and ranked candidate ideas ordered by [`core-principles#cheapest-fix-first`](../core-principles/SKILL.md#cheapest-fix-first) and share of total cost. Pause for confirmation on large climbs before the first edit.

## 3. Iterate one hypothesis at a time

Make one logical change per candidate. Append to the climb log **before** measuring so you cannot fit the story after seeing the numbers:

- Hypothesis and the profiled contributor it targets.
- Predicted metric and direction.
- Guards a mistake would break.

Optimize for the general workload, never for a `dev` fixture's specific sizes or values.

Then run in strict order:

1. **Guard first:** run the correctness guard. Reject any broken candidate immediately without measuring.
2. **Measure cleanly:** use a fast proxy to screen if you have one, then confirm on the real metric (interleaved against the current accepted version for noisy metrics).
3. **Decide by the numbers:**
   - **Accept** only when the predicted metric improves past the noise floor (for noisy metrics, statistically meaningful and at least `3%` gain on the framed statistic, such as median or p95, by default; for deterministic metrics, any verified gain worth the complexity), all guards pass, and the gain pays for the added code complexity. Commit the change alone with before/after numbers in the commit body, then refresh the breakdown because bottlenecks shift.
   - **Keep as trade** only if the user explicitly approves a regression in another metric; report both numbers together.
   - **Reject** everything else. Log the hypothesis, short summary, and numbers so dead ends are not retried unless a new breakdown argues for them.
4. **Sanity-check surprises:** if a measured win exceeds its contributor's share in the baseline breakdown, re-measure before trusting it. After two rejections in a row on a noisy metric, re-run the A/A check and re-profile before trying a third candidate.

## 4. Stop, verify holdout, and report

Stop and state why when the metric reaches the ceiling, budget runs out, remaining contributors are out of scope, or three consecutive candidates fail after refreshing the breakdown.

If you set aside unseen `holdout` inputs, run them once now, comparing the original base commit directly against the final commit. Never tune against holdout results. If `dev` improved while `holdout` stayed flat or regressed, report that plainly as overfitting rather than claiming a general speedup.

Ship only the accepted code changes unless the user asks to commit the benchmark or climb log. Lead the final report with plain-English before/after numbers naming the base commit, exact per-scenario tables, and brief notes on rejected leads, per [`core-principles#explain-the-number`](../core-principles/SKILL.md#explain-the-number).
