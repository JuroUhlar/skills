---
name: perf-review
description: Use when the user invokes perf-review or asks to gather data for their own performance review or self-assessment.
disable-model-invocation: true
---

# Performance review

Collect one person's GitHub, Slack, Jira, and Notion activity for a review period and the same period a year earlier, then build an interactive HTML report comparing them, with highlights.

Collection and analysis are separate steps. Collectors write raw local files, and `build-report.ts` derives every metric and applies the bot and automation rules, so changing a definition needs no recollection. Scripts are TypeScript run by Node 22.18 or later with no dependencies; [`scripts/records.ts`](scripts/records.ts) holds the schema of every data file.

## 1. Clarify

Ask once, in one message, and wait:

- Person: default the user. For someone else (peer or upward review), pass `--user` to each collector: GitHub login, Slack `@handle` or user ID, Jira email or account ID, Notion email or user UUID.
- Period: default the calendar year to date. Comparison: the same dates one year earlier, so both periods have equal length.
- GitHub org. Activity outside it is ignored.
- Sources to skip, if any.
- Output folder: default `~/perf-reviews/<year>/`. Never inside a repo: the files quote colleagues' messages.

## 2. Collect

Run the scripts for both periods in parallel, into `DIR/current/` and `DIR/previous/`. Credentials come from the environment; when one is missing, ask the user for it.

```sh
node scripts/collect-github.ts --org ORG --from FROM --to TO --out DIR/current/github.json [--user LOGIN]
SLACK_USER_TOKEN=... node scripts/collect-slack.ts --from FROM --to TO --out DIR/current/slack.json [--user HANDLE_OR_ID]
JIRA_SITE=... JIRA_EMAIL=... JIRA_API_TOKEN=... node scripts/collect-jira.ts --from FROM --to TO --out DIR/current/jira.json [--user EMAIL_OR_ID]
node scripts/collect-notion.ts --from FROM --to TO --out DIR/current/notion.json [--user EMAIL_OR_ID]
```

Keys go in the skill's gitignored `.env.local` (`JIRA_SITE`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `TYPESAFE_API_KEY`, `NOTION_TOKEN_FILE`, optionally `SLACK_USER_TOKEN`). `NOTION_TOKEN_FILE=.notion-token.json` keeps the token in the skill folder, also gitignored. Every script loads it; variables set in the shell win.

- GitHub: `gh` auth, a few minutes per year.
  - `authored`: PRs GitHub attributes to the user, merged in the period. Includes coding-agent PRs they assigned.
  - `reviewed`: others' PRs the user reviewed in the period, merged or not.
- Slack: a user token with `search:read` and `channels:read`, about 4 minutes per year. Keeps public channels, including archived ones. `skipped_non_public` counts the DMs and private-channel messages left out.
- Jira: an API token from `https://id.atlassian.com/manage-profile/security/api-tokens`.
  - `implemented`: Done tickets assigned to the user, resolved in the period, with `started`: the first move into an In Progress status.
  - `reported`: tickets the user created in the period.
- Notion: the public API sees only pages shared with an integration, so the script calls Notion's hosted MCP server (`mcp.notion.com`) as the user. Get the token once with `node scripts/notion-login.ts`; the user approves in the browser, and it saves to `NOTION_TOKEN_FILE`. Keep the file outside commits: it reads everything the user can.
  - `pages_created`, `pages_edited`: workspace search, one month at a time. Private pages and personal Home views are excluded; `skipped_private` counts them.
  - `comments`: the user's comments in the period, on those teamspace and shared pages only, plus `discussions` for reply context.

## 3. Check the data

Run `node scripts/build-report.ts DIR` and read the counts and data notes before analysis:

- The "automated PRs left out" list: a human PR wrongly flagged, or a machine user that slipped through. Count comment authors in `authored[].comments` to find machine users; pass them with `--bots a,b`.
- The repo breakdown: a repo that was renamed or replaced during the two periods shows as two repos and skews the comparison. Pass `--same-repo old=new` to count them as one.
- Largest merged PRs: lockfiles and standard generated or vendored files are excluded from diff sizes automatically. Pass `--ignore-files glob` to drop repo-specific data dumps or generated specs.
- Save those once in `DIR/config.json` (`{"bots": [...], "same_repo": {"old": "new"}, "ignore_files": [...]}`): `score-jev.ts`, `prepare-batches.ts`, and `build-report.ts` read it automatically, with CLI flags layered on top.
- PRs with a non-empty `truncated` list hit a GraphQL page limit, so their comment counts are lower bounds.
- Months with zero activity: a holiday, or a failed search.

## 4. Highlights

Current period only.

1. `node scripts/collect-slack-threads.ts --in DIR/current/slack.json --out DIR/current/slack-threads.json` fetches the threads the user posted in, so each reply is judged with the thread start and the messages above it, plus every message's emoji reactions. Needs `channels:history` and `users:read`; about 20 minutes a year, resumable. Run it for `previous/` too: the report's appreciation and laugh counts compare both years.
2. `node scripts/score-jev.ts DIR` scores every message and comment with [Jev](https://docs.typesafe.ai/primitives/score.md), a model that rates text against described levels, on the criteria in [references/jev-criteria.json](references/jev-criteria.json) (insight; initiative, asked as two questions, where the work came from and how big the problem was, scoring the lower; helping; design: technical or process design; captain: deciding and acting rather than asking permission; empowering: leaving colleagues their own calls or coaching them to decide). Humor comes from laugh reactions instead, which the report counts. Writes `DIR/scores.jsonl`; about a minute and a few cents per year. Each message comes with the PRs it links and their tickets (the PR's size, who reported the ticket, its epic, when it was created), so a bare "here's a PR" for assigned work scores differently from one for self-started work. Pass `--same-repo old=new` for each repo renamed since its PRs were linked in Slack (`gh api repos/ORG/OLD --jq .full_name` gives the new name), and the same flags to `prepare-batches.ts` and `build-report.ts`. Edit the criteria file to change what is scored, then delete `scores.jsonl` and rerun.
3. `node scripts/prepare-batches.ts DIR` writes `DIR/batches/NN.txt` with the items in the top 5% of some criterion (and above the criterion's `floor`, if it sets one, which favours fewer, surer picks), strongest first, each with its thread. A thread's items stay together as one effort. Slack markup is shown as plain text.
4. Give each batch to a sub-agent with [references/highlights.md](references/highlights.md), all in parallel.
5. Merge their candidates: drop duplicates of one effort, keep the 15 to 25 strongest, and write `DIR/highlights.json` in the `highlight` shape from `records.ts`. `build-report.ts` rejects a file that doesn't match, naming the bad field.

## 5. Report

Run `build-report.ts DIR` again (it reads `DIR/config.json`, plus any `--bots`, `--same-repo`, or `--ignore-files` flags). `report.html` has the comparison table with definitions, monthly charts, breakdowns, the scored standouts per criterion, highlights, data notes, and searchable, sortable PR, ticket, and Notion lists. Open it locally. Ask before publishing it anywhere: it holds colleagues' names and messages.

Report each number with its comparison, and say which sources were missing.

## 6. Draft a review form (optional)

When the user provides a self-review form or rubric:

- Read `DIR/metrics.json`, not `report.html`. It holds everything the report shows, including `highlights`, year-over-year numbers, monthly standouts, details, and caveats.
- Drill into `DIR/batches/*.txt` or `DIR/scores.jsonl` when you need full quotes or thread context (standout text in `metrics.json` is clipped to 280 characters).
- Back every rating and claim with checked numbers (with their comparison) and clickable links to PRs, tickets, Slack threads, or Notion docs.
- Use negative or tail signals (such as rising p90 review turnaround, large PRs, or low `empowering` counts) for honest growth sections instead of skipping them.
- Name what the data cannot prove (OKR business outcomes, 1:1s, DMs, peer feedback) so the user can add them.
- Follow [`write-well`](../write-well/SKILL.md).
