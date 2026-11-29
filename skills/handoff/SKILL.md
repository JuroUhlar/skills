---
name: handoff
description: Write a self-contained handoff summary and save it to HANDOFF.md for a fresh session or another agent.
disable-model-invocation: true
---

# Handoff

Write a summary a fresh session can start from with no other context. Save it to `HANDOFF.md` in the scratchpad (or the working directory if there is none), print its absolute path, and print the summary so the user can paste it.

## Include

- **Goal and state:** what the user wants (in their words where it matters), what is done, in progress, and not started, plus branch, uncommitted changes, and open PRs.
- **Decisions and user corrections:** what was decided and why, options the user rejected (so the next session does not re-propose them), and preferences stated in this conversation.
- **Evidence and dead ends:** commands, exact error messages, `path:line` pointers (never paste file contents), and failed approaches so they are not retried.
- **Next step and open questions:** the single concrete next action and anything that still needs the user.

Stop doing task work once handoff starts; every extra turn re-reads the whole context.
