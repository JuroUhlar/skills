---
name: visual-pr-description
description: Create or update a GitHub pull request description with a compact visual change outline. Use when writing or updating the description of the user's own PR.
metadata:
  inspiration:
    - https://github.com/humanlayer/skills/tree/main/plugins/visual-pr/skills/visual-pr
---

# Describe a pull request

Write or update a concise PR description that explains why the change exists and the shape of the implementation. Match ceremony to scope: tiny changes get a minimal description. Describe the branch's end state; never narrate earlier attempts, review rounds, or what did not work.

## Workflow

1. Check the branch for a PR: `gh pr view --json url,number,title,state,baseRefName,headRefName 2>/dev/null`.
   - Creating a new PR (for example in [`stage-pr`](../stage-pr/SKILL.md)): pass the body to the create call.
   - Asked to explain or preview: print the description in chat. Publish only when asked to create or update the PR body.
   - No PR exists otherwise: stop and offer [`stage-pr`](../stage-pr/SKILL.md). Never commit, push, or create a PR from this skill (committing follows [`commit-rules`](../commit-rules/SKILL.md)).
2. Gather only needed context: linked ticket/artifacts, complete PR diff, and enough surrounding code to explain behavior and ownership.
3. Redact private details in any repo: exclude customer or org names, user emails, support-ticket contents, secrets, and personal data; describe the technical symptom instead. In public repos, also leave out vault or secret names. Slack and Jira links are fine.
4. Draft the body using the template below. When updating an existing PR, rewrite to the template rather than appending, while preserving author-written sections (notes, screenshots, links); note any section you remove.
5. Publish with `gh pr edit {number} --body-file - <<'EOF'` (or `--body-file - <<'EOF'` on `gh pr create`) so backticks and `$` in Markdown code blocks are never expanded by the shell, verify the update succeeded, and reply with a short summary and PR link.

## Template

Keep to these sections only; omit any section that does not apply.

```markdown
### Context
[TICKET](https://...) | [Related doc](https://...)

### Why
One sentence: the problem this PR solves and what becomes possible once it ships.

### Things to note
- 1 to 3 reviewer warnings, migrations, constraints, deliberate omissions, or surprising decisions (write `- None.` when none apply).

### Verification
At most 3 lines from verify-with-proof: highest-signal end-to-end check and result (no raw logs, omit routine CI lint/unit checks, name what was not verified). Omit if nothing ran.

### Change outline
Compact structural views (not prose, not a copy of the diff, not a file-by-file changelog).
```

## Change outline rules

- Put the ticket link first under **Context**; omit **Context** when there are no links.
- Fill **Verification** from [`verify-with-proof`](../verify-with-proof/SKILL.md#report) (at most 3 lines).
- Pick only the views that clarify this PR and order them to tell the clearest story: SQL tables/API contracts, key data structures or types, pseudocode for business logic, shallow file tree (multi-directory changes), React component tree (hooks/state/boundaries), or call/data flow.
- Prefer `diff` blocks for changes to an existing shape, and full language/`text` blocks when mostly new or clearer without diff markers.
- GitHub colors `diff` lines by their first character (`-` red, `+` green): start a line with `-` only for real removals; never put `old -> new` on a `-` line.
- Use a Markdown table for multi-attribute lists such as dependency bumps (`Package | From | To | Why`).
- Keep code block lines under ~80 characters so reviewers do not scroll sideways.
- Write in plain human prose per [`write-well`](../write-well/SKILL.md).
