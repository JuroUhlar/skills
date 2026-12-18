---
name: stage-pr
description: >-
  Open a draft pull request for current work or branch. Iterate until CI is green and Copilot review approves.
  Use when the user asks to open, create, or stage a PR, or make a PR reviewable or ready for review.
---

# Make a PR reviewable

Before opening a PR, run [`simplify-code`](../simplify-code/SKILL.md) on the branch diff unless it already ran or the diff is a tiny single-file change. Check `git diff --stat origin/<base>...HEAD` against `simplify-code`'s fan-out threshold (>300 non-test lines or >5 files) and run the full 3+1 `thinker` pass when exceeded; never substitute a mental skim. State the `simplify-code` outcome (cuts applied or clean pass) when reporting the PR. Then open the PR in a draft state, with its body written by [`visual-pr-description`](../visual-pr-description/SKILL.md). Keep iterating until CI is green and the requested Copilot review approves. Leave the PR in draft.

If the work has a ticket (in the branch name, like `INTER-1234-feat-...`, or in the conversation), start the title with `<KEY>: ` and link the ticket in the body. No ticket: ask once whether to link an existing one, create one, or open without.

Before branching or reporting commits as unmerged, check `git diff --stat origin/main..HEAD` (or `gh pr list --head <branch> --state merged`): a squash-merged branch still shows commits in `git log origin/main..HEAD` even when its diff against base is empty.

In changesets repos, check existing unreleased `.changeset/*.md` files before adding one so related changes merge into one entry and each changeset covers one topic. For security fixes shipped directly in a public PR, phrase changesets and PR titles as neutral API/validation updates rather than describing vulnerability mechanics.

## Related skills 

* [`visual-pr-description`](../visual-pr-description/SKILL.md)
* [`pr-comments`](../pr-comments/SKILL.md)
* [`simplify-code`](../simplify-code/SKILL.md)

## Limits

- Never run `gh pr ready`, `gh pr merge`, or `gh pr merge --auto`, and don't force-push or edit CI workflows to force a green result. The PR stays a draft for the user, unless the user said in this session to merge once it's green.
- Reply to and resolve only Copilot (bot) review comments. Never reply to, resolve, or react to a human reviewer's comments unless the user asked in this session, even when asked to "implement" or "address" them. Fix the code, then tell the user in chat which commit addresses which comment, or offer drafted replies (see [`pr-comments`](../pr-comments/SKILL.md#who-not-to-reply-to)).
- Decline a Copilot comment only with a reason you checked this session; an unchecked reason is a guess, so say so or fix it.
- At most 2 Copilot review rounds by default (3 only if round 2 still has a real defect). After the cap, stop and list the open comments instead of chasing another pass.
- The same CI failure survives 2 fix attempts: stop and report what you tried instead of trying a third.
- A notification or check-in that changes nothing gets one line or no reply. Ask a pending question once; don't repeat it on every check-in.
- Stop and report when a failure is outside this PR, or when a comment needs a product call.

## Loop

Refresh state every pass with `gh pr view` and `gh pr checks` (no `--watch`).
Never wait on CI or reviews in the foreground: it blocks the user. Use the harness's PR watch tool (such as `watch_pull_request`) or a background command, then end the turn.
For every failure or review finding 

* Read failing CI log (if exists) and fix failures if they are in this PR or easy to fix. 
  * If the failure is outside this PR or hard to fix, report it and ask the user to fix it.
* Review Copilot findings without getting bullied into scope creep. Judge each against the PR's goal, never accept all by default:
  * **Fix**: a real defect inside the change (fix small nits on round 1 only; on round 2+, fix real defects only so nits do not trigger another review cycle).
  * **Decline** with a checked reason: wrong, taste-only nit after round 1, or contradicts the goal.
  * **Follow-up**: correct but grows the change. Reply that it's out of scope, list it for the user.
* Verify locally (if cheap)
* Push 
* CI starts automatically but you must re-request Copilot review (see below)

Stop when both are true on the current head:

- CI is green.
- The latest Copilot review is on the current head SHA, and every Copilot comment is fixed or declined with a reply. Human comments don't count toward this; they are the user's to answer.

## Request a Copilot review

The GitHub MCP `request_copilot_review` tool and `gh pr edit --add-reviewer @copilot` fail or silently do nothing. Use:

```sh
gh api -X POST repos/{owner}/{repo}/pulls/{n}/requested_reviewers -f 'reviewers[]=copilot-pull-request-reviewer[bot]'
```

Confirm it landed in the timeline (`reviewRequests` can omit the bot):

```sh
gh api repos/{owner}/{repo}/issues/{n}/timeline --paginate --jq '.[]|select(.event=="review_requested" and .requested_reviewer.login=="Copilot")|.created_at'
```

If no request is newer than the push, use GraphQL:

```sh
gh api graphql -f id="$(gh pr view {n} --json id -q .id)" -f query='mutation($id: ID!) {
  requestReviewsByLogin(input: {pullRequestId: $id, botLogins: ["copilot-pull-request-reviewer"], union: true}) { clientMutationId } }'
```

When done, report the PR URL after a fresh read shows green CI and a Copilot approval of the current head. If the branch went through a design pivot or heavy multi-round churn in draft, offer a final pass with [`simplify-code`](../simplify-code/SKILL.md) before handing it over for human review.
