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

1. Check the branch for a PR: `gh pr view --json url,number,title,state,baseRefName,headRefName,body 2>/dev/null`.
   - Explicitly creating a PR (for example in [`stage-pr`](../stage-pr/SKILL.md)): draft the body for the caller's `gh pr create --body-file - <<'EOF'` call.
   - Asked to explain or preview: print the description in chat without publishing.
   - No PR exists otherwise: stop and offer [`stage-pr`](../stage-pr/SKILL.md). Do not commit, push, or create a PR unasked (committing follows [`commit-rules`](../commit-rules/SKILL.md)).
2. Gather only needed context: linked ticket/artifacts, complete PR diff, and enough surrounding code to explain behavior and ownership.
3. Redact private details in any repo: exclude customer or org names, user emails, support-ticket contents, secrets, and personal data; describe the technical symptom instead. In public repos, also leave out vault or secret names. Slack and Jira links are fine.
4. Draft the body using the repo's PR template if present, or the fallback template below. When updating an existing PR, rewrite to that template rather than appending, while preserving author-written sections (notes, screenshots, links); note any section you remove.
5. Publish to an existing PR with `gh pr edit {url} --body-file - <<'EOF'` (or pass `--body-file - <<'EOF'` to the caller's `gh pr create` when explicitly creating one) so backticks and `$` in Markdown code blocks are never expanded by the shell, verify the update succeeded, and reply with a short summary and PR link.
6. **Local videos and screenshots:** `gh` has no API to upload `user-attachments/assets` media. To embed local `.mp4` or image files so GitHub renders them inline (including native `<video>` players), run [`scripts/upload-gh-asset`](scripts/upload-gh-asset) `<pr-or-issue-url> <local-file-path>` (also on `PATH` as `upload-gh-asset`) to get the `https://github.com/user-attachments/assets/...` URL without editing the PR. Paste a video URL on its own line so GitHub renders a native player, or embed an image URL with `![alt](https://...)`.

## Template

- **Repo template (default):** check for a GitHub PR template in `.github/pull_request_template.md` (or uppercase), `.github/PULL_REQUEST_TEMPLATE/`, `PULL_REQUEST_TEMPLATE.md`, or `docs/`. If multiple templates exist, pick the one matching the PR. Follow its sections and checklists, remove untouched HTML comment placeholders, and place the visual change outline in its summary or changes section (or add `### Change outline` when none fits).
- **Fallback template:** when the repo has no PR template, keep to the sections below (plus any preserved author-written sections, which take precedence) and omit any section that does not apply.

```markdown
### Context
[TICKET](https://...) | [Related doc](https://...)

### Why
One sentence: the problem this PR solves and what becomes possible once it ships.

### Things to note
- 1 to 3 scannable reviewer notes (warnings, migrations, constraints, deliberate omissions, or surprising decisions). For multi-PR or cross-repo changes, cross-link companion PRs in `Context` and state whether they can merge in any order or require a specific rollout sequence. Write `- None.` when none apply.

### Verification
At most 3 lines from verify-with-proof: highest-signal end-to-end check and result (no raw logs, omit routine CI lint/unit checks, name what was not verified). Omit if nothing ran.

### Change outline
Compact structural views (not prose, not a copy of the diff, not a file-by-file changelog).
```

## Rules

- Fill **Verification** from [`verify-with-proof`](../verify-with-proof/SKILL.md#report) (at most 3 lines).
- Keep each bullet in **Things to note** and **Verification** to one short sentence. When a note covers multiple points, use a bold topic lead-in with 2 to 3 nested bullets instead of a multi-sentence paragraph.
- Pick only the views that clarify this PR and order them to tell the clearest story: SQL tables or API contracts, key types, pseudocode, shallow file trees, component or call trees, worked-example traces, or Mermaid (`sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, `flowchart`, under ~8 nodes). Load [`references/visual-formats.md`](references/visual-formats.md) for concrete examples.
- Prefer `diff` blocks for changes to an existing shape (including trees and pseudocode), and full language/`text` blocks when mostly new or clearer without diff markers.
- GitHub colors `diff` lines by their first character (`-` red, `+` green): start a line with `-` only for real removals; never put `old -> new` on a `-` line.
- Use a Markdown table for decision/truth tables or multi-attribute lists such as dependency bumps (`Package | From | To | Why`).
- Keep code block lines under ~80 characters so reviewers do not scroll sideways.
- `#<number>` links to the GitHub issue or PR in that repo, careful about accidentally linking something unrelated.
- Write in plain human prose per [`write-well`](../write-well/SKILL.md).
