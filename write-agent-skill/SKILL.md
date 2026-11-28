---
name: write-agent-skill
description: Use when writing, editing, or reviewing agent skills.
---

- also load [`write-well`](../write-well/SKILL.md) before editing a skill.
- optimize for the reader first, then brevity, per [`write-well#over-compression`](../write-well/SKILL.md#over-compression): write full plain-English sentences, not telegraphic fragments, arrows, or ambiguous overloaded terms (like "worker" or "surface"), and explain any term of art inline or with a BAD/GOOD pair.
- before finishing an edit, check sibling lists and sections for overlapping rules and cut duplicates.
- prefer positive rules (what to do) over negative rules (what to avoid). Keep explicit prohibitions ("never", "no") only for hard safety limits and strong model habits that positive phrasing alone won't stop (em dashes, `git push`, `as any`).
- must be generic (not rely on specific harness, model, codebase structure, etc.)
- Don't overfit content to the specific session that prompted the change, only keep what is generally useful. No narratives or one-off examples.
- never put credentials or tokens in a skill, use gitignored `.env.local` files instead if useful.
- prefer bullet points over paragraphs of 3+ lines.
- short skills (default, < 30 lines) can just be nested bullet points, longer skills need sub headings for each substantial linkable unit (principle, rule, step).
- use BAD vs GOOD examples when useful to illustrate, but don't overdo it.
- `description` is only to trigger the skill, not summarize it, not describe it.
- only keep non-obvious stuff that a current mid-sized SOTA model (Opus 5.5, Sol 6) wouldn't already know or do by default from training data
- folder name matches `name` in frontmatter.
- reference other skills with relative links (`[tdd](../tdd/SKILL.md)`), and make sure they exist. When you mean one section, link to it (`../tdd/SKILL.md#the-loop`).
- link to another skill instead of restating it; repeat only the line needed at the decision point.
- stay consistent with sibling skills: same file and concept names, follow [`write-well`](../write-well/SKILL.md). Grep other skills for terms you introduce.
- `metadata`
  - use `metadata.source` (URL to skill) if skill is exact copy of open-source skill
  - use `metadata.inspiration` (URLs) if skill is inspired by open-source skill or skills
    - max 3 URLs, the most influential ones (frontmatter loads with the skill and costs context)
  - leave metadata empty for custom written skills
