---
name: pr-comments
description: Use when replying to or resolving PR review comments, or staging/drafting PR review comments without posting them. Covers mechanics, not judgment about what to fix.
---

# PR comments

Prefer `gh` over GitHub MCP (MCP review calls often fail on SAML-protected orgs).

## Voice

Write as the user.

- Terse. No thanks, no "good catch", no filler.
- No em dashes, no long paragraphs. For longer comments: bullet points, code snippets, diffs, scannable structure.
- Backticks on identifiers.

## Reply to review comments

### Who (not) to reply to

- Bots (Copilot etc.): reply and resolve freely. Decline only with a reason you checked this session; otherwise call it a guess.
- Humans: never reply, resolve, or react unless the user says so in this conversation, even when asked to "implement" their comments. Fix the code, list which commit addresses which comment (or draft replies) in conversation, leave posting to them.

### Reply body

- Default: `Fixed in <sha>.`
- Add a few words only if the fix is non-obvious.

```
Fixed in 879dfc3. Declared it as `const` so the snippet is safe under strict mode. 
```

### Reply flow

1. Fix, commit, push (SHA must resolve on the PR).
2. Reply:
   ```sh
   gh api repos/<owner>/<repo>/pulls/<n>/comments/<comment_id>/replies -f body='Fixed in <sha>.'
   ```
3. Resolve addressed threads with GraphQL `resolveReviewThread` (REST can't). Get the thread `id` by matching the REST comment `id` to `reviewThreads.comments.databaseId`.

### Resolve only what you fixed

Leave skipped or disputed threads open. Bots: say why in the reply. Humans: tell the user. A reply explaining why nothing changed is not a fix; the thread stays open.

## Stage review comments

Create comments in a pending review. Never submit (omit `event`). The user posts via Files changed → Finish your review.

- Stage only comments worth the author's time: drop speculative guards and tests for trivial wiring even if they appeared in the review report.
- Re-fetch the live `headRefOid` and check commits pushed since the review before staging.
- Prefix non-blocking comments with `nit: `.
- Illustrate fixes with a `suggestion` block when the change is self-contained on the commented lines; use a short `diff` block when it also touches imports, other lines, or other files so a one-click suggestion won't break the build.

### One pending review

- One pending review per user per PR. Reuse yours if it exists, else create one.
- Add comments to it with GraphQL `addPullRequestReviewThread`, using the review's `node_id` (`PRR_...`), not numeric `id`.
- Before editing or deleting staged comments, re-query the pending review's live comment `node_id`s (the user may have edited or deleted some in the UI) and delete with GraphQL `deletePullRequestReviewComment`.
- Confirm `state: PENDING` and stop.

### Staging traps

- `POST .../reviews/{id}/comments` → 404.
- `POST .../pulls/{n}/comments` opens a second pending review → 422.
- Files outside the diff can't be commented. Attach to a related changed file and say so.
- A review body set through the API is dropped when the user submits. Give the body in chat as fenced markdown for the user to paste.
- Deleting the last pending comment deletes the whole pending review.
- Once the user has seen the staged review, change it only when asked.
