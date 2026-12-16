# Agent skills

My personal agent skills for planning, building, verifying, and reviewing code.
Grouped by workflow stage.

Heavily inspired by [pstack](https://github.com/cursor/plugins/tree/main/pstack), streamlined for brevity and lower token cost, and tuned to how I work.

## Install

Install the `all` plugin to get every skill, including the [`pmode`](skills/pmode/SKILL.md) router that links them into one workflow. Or install individual skills; each is its own plugin. Don't install both, or every skill loads twice. The same applies to plugins installed in claude.ai: Claude Code syncs them in as `<name>@synced`. `setup/install.sh` disables those.

Claude Code:

```
/plugin marketplace add JuroUhlar/skills
/plugin install all@juraj-skills
```

Skills are then available as `/<plugin>:<skill>`, for example `/all:tdd`, or `/tdd:tdd` for the individual plugin.

Plugins are unversioned, so every push to `main` is an update. To receive updates automatically, turn on auto-update under `/plugin` → Marketplaces → `juraj-skills`. Otherwise run `/plugin marketplace update juraj-skills`.

Claude chat (claude.ai): Customize → Plugins → Add → Add marketplace, enter `JuroUhlar/skills`, then install the plugins you want.

Any agent harness, with [`skills`](https://github.com/vercel-labs/skills):

```
npx skills add JuroUhlar/skills
```

Local checkout (Claude Code, Codex, GitHub Copilot CLI, opencode): clone this repo anywhere and run [`setup/install.sh`](setup/install.sh). It symlinks each folder under `skills/` into `~/.agents/skills/` (leaving local-only skills untouched) and installs the hooks, global rules, and subagents; see [`Claude Code installation.md`](Claude Code installation.md).

## Skills

> Note: when adding or removing a skill under `skills/`, update this list and run `npm run build` to regenerate `.claude-plugin/marketplace.json`. `npm run check` (also run in CI) catches the rest.
> Local private skills prefixed `fp-` live in `~/.agents/skills/` outside this repo.

### Entry point

* [`pmode`](skills/pmode/SKILL.md) triggers when a conversation opens with a multi-step engineering task, such as a feature, bug fix, or refactor. It picks a playbook and runs the skills below in order, pausing at decision gates. Single-job requests (PR reviews, CI debugging, standalone test rewrites), questions, and trivial edits skip it.

### Building non-trivial stuff

1. Get shared understanding.
   1. [`grill-me`](skills/grill-me/SKILL.md)
2. Capture shared understanding 
   1. [`to-spec`](skills/to-spec/SKILL.md) (spec is client-exposed interface + expected behavior, NOT line-by-line implementation plan)
3. (Optional) Plan implementation steps
   1. [`to-tickets`](skills/to-tickets/SKILL.md) Prefer building in vertical slices (tracer bullets), not horizontal layers.
4. Implement.
   1. [`tdd`](skills/tdd/SKILL.md)
5. Verify it works
   1. [`verify-with-proof`](skills/verify-with-proof/SKILL.md)
6. Self-review
   1. [`simplify-code`](skills/simplify-code/SKILL.md)
   2. [`code-review`](skills/code-review/SKILL.md)
   3. [`tdd`](skills/tdd/SKILL.md) (test audit)
   4. Apply [`core-principles`](skills/core-principles/SKILL.md)
7. Human review
   1. [`visual-pr-description`](skills/visual-pr-description/SKILL.md) ships a [PR-create hook](skills/visual-pr-description/hooks/pr-create-reminder.sh) (Claude Code plugin only) that reminds Claude to write a new PR's body with this skill, and warns when the repo is public.
      * [`show-me`](skills/show-me/SKILL.md)
      * [`explain-diff`](skills/explain-diff/SKILL.md) writes an interactive HTML explainer of a change, with a quiz.
   2. [`stage-pr`](skills/stage-pr/SKILL.md)
   3. [`pr-comments`](skills/pr-comments/SKILL.md) ships a [reply hook](skills/pr-comments/hooks/review-reply-reminder.sh) (Claude Code) that reminds Claude a declined review comment needs a reason checked this session.

### UI

* [`prototype-ui`](skills/prototype-ui/SKILL.md) builds 3 to 5 divergent working versions of a UI piece behind an instant visual picker, then promotes the chosen direction and removes the prototype files.
* [`break-ui`](skills/break-ui/SKILL.md) stress-tests a UI component or screen with realistic, schema-backed worst-case data and reports breaks before fixing.
* [`emil-design-eng`](skills/emil-design-eng/SKILL.md) applies Emil Kowalski's design-engineering rules for UI polish: press and hover states, popover origin, tooltip timing, easing and duration choices, and drag details.
* [`animate`](skills/animate/SKILL.md) builds an animation from scratch, deciding first whether it should animate at all, then tool, properties, curve, duration, interruption, and exit, using the recipes in its `RECIPES.md`.
* [`review-animations`](skills/review-animations/SKILL.md) reviews motion code against a strict craft bar and gives a Block or Approve verdict with a Before / After / Why table. Invoke by name.
* [`mobile-native`](skills/mobile-native/SKILL.md) fixes the platform details that make a web app feel like a website on a phone, such as sticky hover, tap flashes, `100vh`, inputs that zoom, and safe areas.
* [`learn-taste`](skills/learn-taste/SKILL.md) turns the user's design corrections from a session into written rules, with their reasons, in `DESIGN.md`, a project skill, or a lint check. Invoke by name.
* [`web-design-guidelines`](skills/web-design-guidelines/SKILL.md) reviews UI code against Vercel's Web Interface Guidelines (accessibility, focus, forms, animation, typography, touch) and reports findings as `file:line`.

### Architecting, gardening

Ordered from highest-leverage structural checks down to prose:

* [`improve-codebase-architecture`](skills/improve-codebase-architecture/SKILL.md)
* [`improve-codebase-guardrails`](skills/improve-codebase-guardrails/SKILL.md)
* [`create-verification-skill`](skills/create-verification-skill/SKILL.md)
* [`improve-codebase-docs`](skills/improve-codebase-docs/SKILL.md)

### Agent rules and nudges

* [`write-well`](skills/write-well/SKILL.md)
* [`typescript-best-practices`](skills/typescript-best-practices/SKILL.md)
* [`commit-rules`](skills/commit-rules/SKILL.md) ships a [pre-push hook](skills/commit-rules/hooks/pre-push-reminder.sh) (Claude Code plugin only). It blocks a branch's first push once so Claude checks the branch name, then reminds Claude to update the open PR's description.
* [`orchestrator`](skills/orchestrator/SKILL.md) ships an [agent-type hook](skills/orchestrator/hooks/agent-type-reminder.sh) (Claude Code) that reminds Claude to pick a subagent role by job when it spawns an untyped or `general-purpose` subagent.

### Debugging

* [`diagnose-bug`](skills/diagnose-bug/SKILL.md)

### Security

* [`security-advisory`](skills/security-advisory/SKILL.md)
* [`security-model`](skills/security-model/SKILL.md) writes or audits a repository's `SECURITY_MODEL.md` (exposure, trust boundaries, enforced invariants, reportable finding classes, and owner-confirmed exclusions) for security reviewers and scanners. Invoke by name.
* [`claude-security-projects`](skills/claude-security-projects/SKILL.md) creates and configures Claude Security projects, using the internal API for what the connector can't set (excluded folders, context-only repositories). It updates itself when the API changes.
* [`snyk-api`](skills/snyk-api/SKILL.md) reads Snyk dashboard data (orgs, projects, issues) through the REST API. The token stays in the gitignored `.local.env`.

### Meta

* [`write-agent-skill`](skills/write-agent-skill/SKILL.md) ships a [skill-edit hook](skills/write-agent-skill/hooks/skill-edit-reminder.sh) (Claude Code) that reminds Claude to load it and `write-well` before its first `SKILL.md` edit in a session.
* [`handoff`](skills/handoff/SKILL.md)

### Tools

* [`edit-notion-page`](skills/edit-notion-page/SKILL.md)
* [`jira-acli`](skills/jira-acli/SKILL.md) formats Jira work item descriptions as Atlassian Document Format (ADF) JSON when using `acli`.
* [`t3-unsettle`](skills/t3-unsettle/SKILL.md) watches a pull request or Slack thread and unsettles a T3 Code thread when new comments or replies arrive.
* [`reframe`](skills/reframe/SKILL.md) upgrades a rough or shallow prompt before running it: maps expert terms and neighboring fields, names practitioner methods, raw source material, and external checks, and rewrites the prompt for [`pmode`](skills/pmode/SKILL.md). Invoke by name.
* [`council`](skills/council/SKILL.md) asks the other frontier models (Opus, Sol, Neon; `hard` mode: Fable, Astra, Neon, Grok) via Claude and GitHub Copilot, not Codex, for independent second opinions and reports where they agree and differ. Invoke by name.
* [`swarm`](skills/swarm/SKILL.md) runs a multi-stage OpenCode Code Mode (`agent()`/`llm()`) swarm: optional pre-scout, parallel cheap workers across disjoint lenses, one whole-report strong synthesis pass, and optional verification spikes. OpenCode Code Mode only; invoke by name.
* [`browser-tools`](skills/browser-tools/SKILL.md) picks between the built-in browser, `browse` (as the user, with their logins) and `chrome-devtools`, and holds the Chrome profile ids. Its [hook](skills/browser-tools/hooks/browser-first-use.sh) (Claude Code) reminds Claude to load it on the first browser call in a session.
* [`record-browser-video`](skills/record-browser-video/SKILL.md) records browser demos and bug repros as one continuous MP4 with a smooth cursor overlay, click pulses, post-processed zoom, chapter cards across tab/browser switches, and trimmed pauses.
* [`reflect`](skills/reflect/SKILL.md) mines the current session for durable lessons and routes each to a skill edit or repo backlog item.
* [`audit-chat-history`](skills/audit-chat-history/SKILL.md) runs the [`reflect`](skills/reflect/SKILL.md) taxonomy across monthly Claude Code transcripts to track failure points, repo gaps, and skills that don't load or don't work.
* [`hill-climb`](skills/hill-climb/SKILL.md) runs hypothesis-driven performance optimization with an A/A noise floor, profiling, correctness guards, and holdout verification.
* [`socratic-tutor`](skills/socratic-tutor/SKILL.md) teaches a topic through diagnostic checks, one-question-at-a-time Socratic drills, an ASCII skill map, and spaced review instead of lecturing.
* [`jev`](skills/jev/SKILL.md) runs TypeSafe's Jev API over large JSONL batches to screen, rank, classify, deduplicate, or triage text and screenshots before the agent reads the shortlist. Asks before calling the API.
* [`perf-review`](skills/perf-review/SKILL.md) collects your GitHub, Slack, Jira, and Notion activity for a review period and the year before, and builds an HTML report comparing them, with highlights. Invoke by name.

### Experimental

Invoke only by name; not yet linked from other skills.

Everybody goes from spec to code. But going from code to spec is also powerful: 

* [`exp-formal-verification`](skills/exp-formal-verification/SKILL.md) model-checks a design with TLA+ and [everystate](https://github.com/mattzcarey/everystate) to find races and bad step orders.
* [`exp-reverse-spec`](skills/exp-reverse-spec/SKILL.md) extracts an outside-in behavior spec from existing code using a uniform matrix of variants and failure cases to surface bugs, contradictions, and missing edge cases.
* [`exp-fuzz`](skills/exp-fuzz/SKILL.md) hunts bugs across input domains and action sequences using property-based, differential, and stateful fuzz testing.
* [`exp-comment-audit`](skills/exp-comment-audit/SKILL.md) audits diffs or repos against a strict comment keep list, verifies workaround claims, and flags unsafe suppressions and prose-enforced constraints.

## Subagents

[`agents/`](agents/README.md) defines subagent roles with a model tier each: `thinker` (strong), `fixer` (mid), `clerk` (cheap), and a read-only `Explore` (cheap). `setup/install.sh` writes them for Claude Code, Codex, GitHub Copilot CLI, and opencode (which keeps its built-in `explore`).

## Evals

[`evals/`](evals) checks which skill loads for typical opening prompts. Each run is a real model call on your account (about $0.03 per case on Sonnet). To run it against the working tree:

```
npm run eval
npm run eval -- --case bug-issue   # one case
```

It bundles the public skills into a temporary plugin and runs `claude plugin eval` with cheap defaults:

- `--ablation none` skips the no-plugin baseline, which halves the runs.
- `--runs 1` instead of the default 3. Pass `--runs 3` to measure a trigger rate.
- `--max-cost-usd 3` stops the run at that cost.
- `--case 'control-*'` or `--case bug-issue` runs only the cases a change affects.
- `--model sonnet` is the default (more than 2x cheaper than Opus). Pass `-- --model opus` only when investigating an Opus-specific routing miss.
- Cases stop after `max_turns: 1`, and graders are free `tool_used` checks, not paid LLM judges.
- Run it by hand after changing a description, not in CI on every push.

## Inspiration

* [mattpocock/skills](https://github.com/mattpocock/skills)
* [poteto pstack](https://github.com/cursor/plugins/tree/main/pstack)
* [Obra superpowers](https://github.com/obra/superpowers)
* [humanlayer/skills](https://github.com/humanlayer/skills)
* [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT)
* [vercel-labs/agent-skills web-design-guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) (MIT)

## License

MIT, see [LICENSE](LICENSE). Some skills adapt MIT-licensed material from the projects above.


