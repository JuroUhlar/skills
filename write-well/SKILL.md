---
name: write-well
description: Use when writing or editing longer prose (docs, READMEs, PR descriptions, Slack or email drafts, commit bodies), or when asked to rewrite or edit text.
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/unslop
---

# Write well

## Preferences

- Maximize clarity and brevity.
- Describe the end state, not how you got there or what did not work.
- Front-load the condition and the answer: put the trigger before the action ("To reset the cache, run X") and open each section with its conclusion. 
- For messages others will read (Slack replies, PR comments), keep it to at most 3 sentences unless asked for more.
- Pick one term per concept (matching the codebase or glossary) and repeat it consistently.
- Name the actor (active voice): write "the SDK refreshes the token", not "the token is refreshed", unless the actor does not matter.
- Show one concrete example instead of describing a format, config, or behavior in abstract prose.
- No paragraph over 3 lines; turn longer ones into lists or structured text.
- Turn lists of more than 3 items into bullet lists instead of writing them inline.
- Use plain words, or explain a term of art the reader may not know.
- Give every number meaning: compared to what, and whether that is good or bad.
- Make PRs, issues, users, docs, and repos clickable links, linking to the section (`doc.md#anchor`) when possible.

## Unslop

Scan, rewrite preserving tone, then audit: "What still reads AI-generated?"
- Cut superficial `-ing` clauses ("highlighting...", "ensuring..."), vague attributions ("some argue"), `"Not just X, but Y"`, forced rules of three, and false ranges ("from X to Y" off a scale).
- Replace fancy "is" ("serves as", "stands as", "boasts", "features") with "is" or "has", and drop filler ("utilize", "facilitate", "in order to", "crucial", "delve", "landscape", "pivotal", "underscore").

## Style

- No em dashes (or en dashes, parentheses, or hyphens used as dashes); use periods or commas.
- Sentence case headings, straight quotes, no decorative emojis, no boldface on every proper noun.
- Inline-header lists: keep a bold lead-in only when it adds new detail, not when it restates the line.
- Colons only before a list or example, never as mid-sentence connectors.
  - BAD: "If you're coming from cron: instead of schedules, describe conditions."
  - GOOD: "Describe when the scheduler should fire in plain English."

## Say what it does, not how it feels

Name the mechanism or number, not a feeling ("a column rename fails the build", not "types that follow your schema"). If a sentence cannot be restated as a concrete instruction, fact, or number, or could appear unchanged in another project's docs, cut it.

## Literal over figurative

- Drop metaphor nouns: substrate, wedge, vector, locus, nexus, primitive, harness (as metaphor), surface (as in "API surface"), bedrock, scaffolding, paradigm, gold-plating, ratchet, evacuate (for moving code), endgame, north star, flywheel.
- Drop mannered prose: aphorisms ("wire it or delete it"), rhetorical fragments, personified code ("the plan holds it"), figurative verbs ("rides along", "stands on").

## Over-compression

Get brevity by cutting content, not by dropping articles or verbs or by swapping a plain phrase for abstract jargon (write "check the real output, not a file timestamp", not "avoid proxy assertions"). Spell out arrows and abbreviations ("Parser rejects bad date -> exit 2" becomes "The parser rejects a bad date and exits with code 2.").
