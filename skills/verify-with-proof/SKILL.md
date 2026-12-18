---
name: verify-with-proof
description: Use after implementing, before claiming work is done, fixed, or passing, before stating a root cause or review finding as fact, before declaring a blocker, declining a review comment, or describing what a site or UI shows, and when asked to "verify", "prove it works", or "did this fix it".
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/principle-prove-it-works
    - https://github.com/cursor/plugins/tree/main/pstack/skills/create-verification-skill
    - https://github.com/obra/superpowers/tree/main/skills/verification-before-completion
---

# Verify with proof

Never claim work is done, fixed, or passing without evidence observed from the real artifact in this turn. "Should work", "compiles", and "a sub-agent said done" are not evidence.

## Define the check first

State what done means as runnable checks, not a vague impression: name the command, what you will observe, and the expected result. Re-read the spec or ticket and check every requirement, because passing unit tests do not mean all requirements are met.

- BAD: "login works"
- GOOD: "POST /login with an expired token returns 401 and writes no session row; a valid token returns 200 and creates the row."

Make every check capable of failing on the old behavior and passing on the new one. "Runs without error" is not a check. Take expected values from an independent source (the spec or a known-good literal), never recomputed the same way the code computes them.

When the user specifies a gate (a command, an expected output, or "must be empty"), run that exact command and quote its raw output. Treat any mismatch as a failure: stop and report it instead of calling it "effectively clean".

Size your check to the risk. When verifying many similar targets (pages, endpoints, or files), sample them and report how many you checked and how you picked them. Ask before starting any check that takes more than 5 minutes.

When no real check is possible (for example, it requires production access or human clicks), say so, list what you tried, and ask. Never substitute a weaker proxy check.

## Prove it against the real thing

- **Use the real user path:** drive the running app the way a user does (real binary or PTY for a CLI, real browser for a UI, real HTTP request for an API). Avoid internal setters, test-only endpoints, or mocks unless a production boundary already isolates the external system.
- **Pick the right environment for the loop:** run locally while iterating on an unfinished change for fast feedback. When confirming a finished PR in a repo with PR preview deployments, you can verify against the preview URL to test the real deployed build without spinning up the full local stack (check whether it shares a staging backend before mutating data).
- **Read the actual value:** check the real state rather than a cached or derived indicator. Check that a process is alive rather than reading a log timestamp; read back written records or files.
- **Observe side effects:** verify database rows, created files, or sent messages, not only visible UI text.
- **Check dry-run and test modes:** observe what they actually skip, because some still hit the network.
- **Suspect your observation first:** when verification fails or looks strange, verify that your test setup is actually observing the right thing before blaming the app.
- **Calibrate zero-result queries:** before claiming something is absent, unconfigured, or blocked because a search or query returned 0 results, verify the exact field name and value format against a known-present sibling or an unfiltered window around a known event.
- **Reuse existing verification skills:** use the repo's project verification skill (`verify-<app>`) if one exists. Otherwise write a throwaway probe without adding repo dependencies.
- **Cover every entry point:** when a feature has multiple entry points, testing one convenient path is incomplete proof.
- **Prefer reusable scripts:** script the check so a reviewer can re-run it, keep the script and its output as an artifact, and link them from the PR.

## Baseline, then after

Run the exact same command, data, and environment for both baseline and after states, where baseline is the merge base, parent commit, or current broken state.

- **Bug fix:** reproduce the symptom before the fix, then confirm it is gone on the running changed build (not compilation or unit tests alone).
- **Regression test:** write the test, watch it pass with the fix, revert the fix to confirm the test fails, then restore the fix and confirm it passes again.
- **Flaky symptom:** raise the reproduction rate first (loop 100 times, add load, or narrow timing) before judging whether it is fixed.

## Delegation

When a sub-agent reports success, inspect its diff, logs, or screenshots yourself before relaying the result.

## Report

Lead with the verdict and the concrete evidence: exact command, observed output, and before versus after. Include screenshots for visual changes, and state explicitly what you did not verify. If a check could not run, call it "unverified" or "inconclusive". Never soften a failure or imply success you did not observe.

## Hygiene

- **Redact secrets:** replace secret values with `<REDACTED>` in shown commands, outputs, and artifacts. Pass secrets through environment variables and quote only lines that carry signal.
- **Clean up safely:** stop only processes you started (by PID or process group, never by process name), remove scratch files, and keep the evidence folder.
- **Protect sensitive artifacts:** keep sensitive data (such as prompts, private payloads, heap dumps, or private screenshots) minimal in chat and do not write it to disk without consent.
- **Respect shared instances:** never drive a shared instance concurrently when it cannot be isolated.

## Next

If this verified your own change, offer to review the diff with [`code-review`](../code-review/SKILL.md) before handing it off.
