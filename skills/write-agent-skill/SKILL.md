---
name: write-agent-skill
description: Use when writing, editing, or reviewing agent skills.
---

# Write an agent skill

Load [`write-well`](../write-well/SKILL.md) before editing a skill.

## What to include

- Keep only non-obvious rules that a current frontier coding model would not already follow by default.
- Keep only content that is generally useful across sessions. Avoid narratives, one-off examples, or rules overfit to the session that prompted the edit.
- Keep `SKILL.md` generic rather than tied to a specific coding agent, model, or codebase structure. Move tool-specific setup or gotchas into `references/<tool>.md` and link to it from `SKILL.md` so sessions that do not use that tool do not load it.
- Never put credentials or tokens in a skill. Use gitignored `.env.local` files instead when needed.

## Writing

- Write in plain English and direct second-person imperative voice ("check X", not passive "X is checked").
- Optimize for readability first, then brevity, per [`write-well#over-compression`](../write-well/SKILL.md#over-compression): use full sentences instead of telegraphic fragments, arrows, or ambiguous overloaded terms (like "worker", "surface", or "harness"), and explain any term of art inline or with a BAD/GOOD pair.
- Prefer positive rules (what to do) over negative rules (what to avoid). Keep explicit prohibitions ("never", "no") only for hard safety limits and strong model habits that positive phrasing alone will not stop (such as em dashes, `git push`, or `as any`).
- Use BAD and GOOD examples when they clarify a rule, without overdoing them.
- Before finishing an edit, check sibling lists and sections for overlapping rules and cut duplicates.

## Structure

- Prefer bullet points over paragraphs of 3 or more lines.
- Short skills (default, under 30 lines) can use nested bullet points. Longer skills need subheadings for each substantial linkable unit (principle, rule, or step).
- For audit and quality skills (code, architecture, docs, guardrails, tests), open with a short observable checklist of what good looks like, then split **Targeted** (fix one issue) from **Full audit** (evaluate the whole repo or artifact). Skip this for linear procedure skills like `commit-rules` or `handoff`.

## Frontmatter and packaging

- Use `description` only to trigger the skill, not to summarize or document its body.
- Match the folder name to `name` in frontmatter.
- Reference other skills with relative links (`[tdd](../tdd/SKILL.md)`, or `[the loop](../tdd/SKILL.md#the-loop)` for one section) instead of restating them, repeat only the line needed at the decision point, and verify every target exists.
- Stay consistent with sibling skills: reuse existing file and concept names, follow [`write-well`](../write-well/SKILL.md), and grep other skills for terms you introduce.
- Fill `metadata` when useful (for example `contributed-by` or upstream credits), keeping it short since frontmatter loads with the skill:
  - Use `metadata.source` (URL) when the skill is a direct copy of an open-source skill.
  - Use `metadata.inspiration` (at most 3 URLs, the most influential ones) when the skill is inspired by open-source skills.
