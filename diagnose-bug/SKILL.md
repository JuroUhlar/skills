---
name: diagnose-bug
description: Use when the user says "diagnose", "debug this", or "investigate", asks why a CI run, deploy, or job failed, or reports something broken, throwing, failing, flaky, or slow whose cause isn't obvious.
metadata:
  inspiration:
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/diagnosing-bugs
    - https://github.com/obra/superpowers/tree/main/skills/systematic-debugging
    - https://github.com/cursor/plugins/tree/main/pstack
---

# Diagnose a bug

Run the phases below in order. Skip a phase only if you state why.

## CI failure fast-path

When asked why a CI run, deploy, or job failed, read the failing job's log first (`gh run view --log-failed` or the linked CI URL) before building a local loop.

- **Clear cause in the log** (for example, a missing env var, a failing lint check, or a third-party outage): report the exact failing command and error output. Stop if the user only asked why, or confirm locally and fix if they asked for a fix.
- **Opaque or flaky failure** (such as a race condition, a pass-locally failure, or an unclear crash): carry the failing command, commit SHA, and environment details straight into Phase 1 below.

## 1. Build a feedback loop

The feedback loop is the heart of this skill. Once you have a command that reliably reproduces the bug, narrowing down the root cause becomes mechanical. Without a loop, reading code alone will mislead you, so spend most of your upfront effort here.

### Loop options

If the repo has a project verification skill or docs (`README.md`, `CONTRIBUTING.md`), start from how it runs the project. Otherwise pick the simplest option that reproduces the failure, roughly in this order:

- A failing test at whatever level reaches the bug.
- A `curl` or HTTP script against a running dev server.
- A CLI run on a fixture, diffed against a known-good snapshot.
- A headless browser script asserting on the DOM, console, or network.
- A replay of a captured request, payload, or event log.
- A throwaway repro script running a minimal slice of the system with mocked external dependencies.
- A fuzz loop for "sometimes wrong output".
- `git bisect run` when the bug appeared between two known commits.
- A differential run sending the same input through an old and new version or config.
- A human in the loop as a last resort, driven with [scripts/hitl-loop.template.sh](scripts/hitl-loop.template.sh).

### Tighten the loop

- **Make it faster:** cache setup, skip unrelated startup work, and narrow the scope.
- **Make it sharper:** assert the exact symptom, not just "did not crash".
- **Make it deterministic:** pin time, seed randomness, and isolate the filesystem and network.

### Flaky bugs

Aim for a high reproduction rate instead of waiting for a 100% clean repro. Loop the trigger 100 times, run it in parallel, add load, or widen timing windows. A 50% repro rate is debuggable; 1% is not.

### When no loop is possible

Stop and say so. List what you tried, and ask for an environment that reproduces the bug, a captured artifact (such as a HAR file, logs, core dump, or timestamped recording), or permission to add temporary production instrumentation. Do not guess a fix without a loop.

### Loop done when

You have run one named command (showing its invocation and output) that:

- Fails on the real code path and asserts the user's exact symptom.
- Reproduces deterministically, or at a measured high rate.
- Finishes in seconds.
- Runs unattended (involving a human only through the HITL script).

Reading code to form a theory before this loop exists is the exact mistake this skill prevents.

## 2. Reproduce and minimize

- Confirm you are reproducing the user's actual failure, not a nearby one.
- Capture the exact failing symptom so you can check the fix against it later.
- Strip away inputs, callers, config, data, and steps one at a time, re-running after each cut. Stop when removing anything else makes the bug disappear.

## 3. Hypothesize

- Write 3 to 5 ranked hypotheses before testing any of them, so you do not anchor on your first guess.
- Read the real source of the code you suspect, including dependencies (a local checkout if one exists, otherwise the installed package rather than a minified bundle).
- Give each hypothesis a testable prediction: "If X is the cause, changing Y makes the failure disappear." Discard any hypothesis without a prediction.
- Share the ranked list with the user because they can often re-rank it immediately. Do not block on their reply if they are away.

## 4. Instrument

- Test one prediction per probe, changing one variable at a time.
- Prefer a debugger or REPL over broad logging. When you add logs, place targeted logs at boundaries that split your hypotheses instead of logging everything and grepping.
- Tag temporary debug logs with a unique prefix (such as `[DEBUG-a4f2]`) so cleanup is one grep.
- For performance bugs, measure a baseline with a timer, profiler, or query plan and bisect. Plain logs mislead on performance.

## 5. Fix with a regression test

- Write the regression test first whenever a test can reproduce the real bug pattern. Watch out for tests that are too shallow (such as testing a single caller when the bug requires two callers, or a unit test that skips the real triggering chain).
- If no automated test can reproduce the bug, record that as a finding.
- Otherwise follow this sequence: confirm the minimized repro fails, write the failing test, apply the fix, confirm the test passes, and re-run your original Phase 1 loop.

### Fix the root cause

- Fix the underlying bug instead of adding guards, retries, or catch blocks that hide the symptom.
- Fix every instance of the pattern, not only the one reported.
- Do not change a numeric cap (retry limit, timeout, or max size) when two distinct failure modes are lumped together; fix the bad behavior instead.

### When fixes keep failing

- After 2 failed fixes built on the same premise, write the premise down and challenge it.
- After 3 failed fixes, question the surrounding architecture before trying a fourth.

## 6. Clean up

- Confirm your original loop no longer reproduces the bug.
- Confirm the regression test passes, or explain why no automated test was possible.
- Grep to confirm all `[DEBUG-` logs and throwaway scripts are removed.
- State the confirmed root cause in the commit message or PR description.
- Note what structural change or automated check would have prevented this bug class.

## Next

- Offer to prove the user's symptom is gone on the running build with [`verify-with-proof`](../verify-with-proof/SKILL.md).
- If the bug exposed a recurring mistake class or structural gap, offer a separate follow-up pass (in its own commit or PR) with the matching gardening skill:
  - [`improve-codebase-guardrails`](../improve-codebase-guardrails/SKILL.md) to catch the mistake class automatically with types, lint, or CI checks.
  - [`improve-codebase-architecture`](../improve-codebase-architecture/SKILL.md) when weak boundaries or tangled code made the bug easy to introduce.
  - [`improve-codebase-docs`](../improve-codebase-docs/SKILL.md) when missing constraints or stale docs misled contributors.
