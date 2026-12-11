---
name: t3-unsettle
description: Use when asked to watch a pull request or Slack thread and unsettle a T3 Code thread when new comments or replies arrive.
---

# Unsettle a T3 thread on new activity

Unsettle a thread with `t3_thread_organize({ threadId, action: "unsettle" })` (omit `threadId` for the current thread). Call it again with `action: "mark_unread"` if the user also wants an unread badge.

- **Slack threads and silent PR watches**: create a model-free polling job with `automation.create` using `trigger: { type: "every", every: "5 minutes" }` and `action: { type: "code", code }`.
  - Find the exact Slack or PR MCP tool path with `search` before writing `code`.
  - Do not call session-scoped `t3-code-*` tools (such as `t3_thread_organize`) directly inside an `automation.create` code action: background automation runs skip with `<ns>.t3_thread_organize unavailable`. Instead, return `{ state, send: { prompt } }` (and optionally `done: true`) so the wake turn runs `t3_thread_organize({ action: "unsettle" })` and `mark_unread` inside the thread.
  - Seed `state` on the first run (or pass the latest seen comment ID or Slack thread snapshot in `args`) so existing activity does not trigger an immediate wake.
  - `pull_request_read` requires the thread's project root to be a Git repo with a recognized remote (it rejects `url` and `host`). In a multi-repo parent folder (such as `Code/`), use `watch_pull_request({ url, until: "merged" })` + `t3_thread_organize({ action: "settle" })` instead (`until: "checks"` turns the watch off as soon as checks pass and misses later review comments).
- **PRs where the agent should also respond**: use `watch_pull_request` instead of polling. T3 wakes the thread on new comments, reviews, checks, conflicts, merge, or close.
- **When `automation.create` is unavailable**: fall back to T3's `schedule_task` with an `interval` or `webhook` schedule.
