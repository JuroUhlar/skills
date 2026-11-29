---
name: create-verification-skill
description: Use when the user invokes create-verification-skill, or asks to create, audit, or update a project verification skill.
disable-model-invocation: true
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/create-verification-skill
    - https://github.com/cursor/plugins/tree/main/pstack/skills/maintain-verification-skill
---

# Create a verification skill

Generate a project verification skill: a repo-local skill that runs the real app the way a user does and captures proof. [`verify-with-proof`](../verify-with-proof/SKILL.md) uses it. Write for an agent that reads it cold, mid-task, and has never seen the app.

If the repo already has a verification skill, [maintain it](#maintain) instead.

## Start small

Write one short page first, and add detail only when a run shows it is needed.

- Keep the first version to plain instructions in one `SKILL.md` under roughly 80 lines.
- Add a helper script only after a manual step fails or gets repeated across test runs, and explain why in the commit message.
- When the repo's tests already describe user journeys, point to them and record only what they do not show (such as required env vars or flows that cannot run locally). Write per-feature files only when no such tests exist.

```
BAD:  launch/doctor/stop scripts and a features/ file per feature in the first draft
GOOD: one page: what the app is, when to use the skill, where to run it, proof, gotchas
```

## Interview the repo, not the user

Ask the user only for what you cannot observe from the repo.

- **User interface:** identify what users touch (such as a web app, CLI, or API). Pick the primary one and note any others.
- **Run environments:** check docs, CI, and deploy configs for every place the app runs (dev server, local production build, PR preview deploy, or staging deploy), plus required ports, env vars, and auth.
- **Driving tools:** prefer existing test runners and helpers first (such as Playwright specs, terminal helpers, or HTTP endpoints). Fall back to generic tools such as a browser for web apps, tmux or a PTY for CLIs, and HTTP requests for services.
- **Observable proof:** note how to capture results, such as:
  - screenshots
  - terminal transcripts
  - response bodies and exit codes
  - stored state (database rows or files)
- **Isolation:** check whether two instances can run side by side (ports, data directories, and allowed origins). If they cannot, say so in the skill.
- **Sibling repos:** look for verification skills in the org's other repos (`gh search code --owner <org> "name: verify-"`) and match their structure and terms.

If the checkout fails to build or start, fix it or report the exact error before generating the skill.

## Generate the skill

Write `verify-<app>/SKILL.md` in the repo's project skill directory (matching what exists, such as `.claude/skills/` or `.agents/skills/`). Make the `description` name the app and what users interact with, state when to use the skill, and say when to write a normal test instead. Follow [`write-well`](../write-well/SKILL.md), and include only facts confirmed by reading the repo or running it.

### When to use it

- Put any check that should stay true into the repo's test suite. That is the permanent proof.
- Use the verification skill for everything else:
  - prototyping before you know what to assert
  - before-and-after comparisons (`main` versus your branch)
  - screenshots for a human reviewer
  - checks against deployed environments

### Where to run it

- Give each run mode its purpose, a start or discovery command, and a test command.
- Match the mode to the loop:
  - **Iterating on an unfinished change:** run locally (dev server or local build) for a fast feedback loop instead of waiting minutes per push for a preview deploy.
  - **Confirming a finished change on a PR:** use the PR preview deployment when the repo has one. It skips local setup and checks the real deployed build. Document how to find the preview URL from the PR or CI, and whether the preview points at a shared staging backend.
- Ask the user before running against shared or outward-facing targets (such as a staging deploy or shared database).
- Include a before-and-after recipe that runs the same check against `main` and the branch, each with its own evidence.

### Proof

- For a visual app, capture screenshots of each visible result by default. Give a reliable recipe, such as an element screenshot with sticky overlays hidden.
- Store evidence in a gitignored folder inside the workspace so links open from the chat.
- Format screenshot references the way the user's client renders them (use links when inline images do not render).
- Show how to read back side effects (database rows, files, or sent messages).
- Report each check with what was done, what was observed, and `PASS` or `FAIL`. Never turn a `FAIL` into a pass.
- When done, suggest which checks should become permanent tests, without adding them unasked.
- Copy in the applicable rules from [Prove it against the real thing](../verify-with-proof/SKILL.md#prove-it-against-the-real-thing), since teammates may not have that skill.

### Rules

- Never print secrets from env files. List key names only.
- Never stop or reuse a server you didn't start. Stop only what you started, by process group or PID, never by name.
- Don't touch the user's local data or checkout. Use a worktree for fresh state, and copy runtime state into the evidence before removing it.

### Gotchas

One bullet each: the symptom and the fix. Only traps a run actually hit or that you reproduced.

### Keep this skill current

Always include this section: "When a run surprises you and you confirm the cause, add or fix a gotcha here in the same change. Delete gotchas that are no longer true."

## Verify each gotcha at its source

- Reproduce it and quote the actual error. Find the root cause before writing it down.
- Don't copy constraints from memory, notes, or earlier sessions without rechecking.

```
BAD:  "Port 3001 is forbidden." (from an old note)
GOOD: "The default key's workspace allows localhost:3000 only. On 3001, identification returns 403 origin_not_available."
```

## Fix gotchas at the source

- For each gotcha, ask whether a repo config or small code change removes the trap. Propose that fix before documenting a workaround.
- Common traps to fix at the source include:
  - a dev tool rewriting tracked files
  - a test runner silently starting a stale build
  - a report server blocking the shell
  - a test waiting for text that is already on screen
  - a missing optional service logging errors on every run
- Commit those fixes separately from the skill and delete the gotcha.
- Keep a gotcha only when the fix lives outside the repo (such as a dashboard setting or another team) or the trap is inherent.

## Check the evidence yourself

- Open every screenshot before calling it proof. A recipe that succeeds can still capture the wrong thing, such as a sticky header covering the result.
- If you are unsure how the user's client renders images, show one inline and as a link and ask which works.

## Test with cold subagents

Offer this step after the first draft, and repeat until a round reports nothing wrong and no guessing.

1. **Task:** give a fresh subagent only the skill path and a realistic task on an untested feature. Require no deploy, push, or commit, no edits to user data, full cleanup, and evidence saved in a specific folder.
2. **Report:** ask the subagent to return:
   - a verdict with evidence
   - the exact commands it ran
   - every point where the skill was unclear, wrong, or made it guess
   - which gotchas saved time
   - cleanup state
3. **Check:** verify its claims yourself by opening its screenshots and checking ports, worktrees, and `git status`.
4. **Triage:** sort its feedback into "add" and "skip, with reason", and let the user pick.
5. **Commit:** put each round's fixes in a new commit that names the round so history shows why each gotcha exists.

When you verify against a stand-in (such as a local stack instead of staging), list the steps the real target did not get. Those stay unverified.

## Maintain

1. **Scope:** edit only the verification skill. If the skill describes behavior the app no longer has, decide whether it is doc drift (fix the skill) or a regression (report it instead of papering over it).
2. **Source check:** verify that every referenced command, path, env var, and test still exists. Sweep changes since the skill was last touched for new run modes or traps.
3. **Gotchas:** confirm each gotcha still reproduces, and [fix at the source](#fix-gotchas-at-the-source) any that the repo can now prevent.
4. **Live pass:** run one [cold subagent round](#test-with-cold-subagents) on a recently changed feature.
5. **Outcome:** report one status: `clean` (nothing to change), `changed` (one commit or PR of proven corrections), or `blocked` (what blocked it).
