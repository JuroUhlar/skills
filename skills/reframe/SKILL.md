---
name: reframe
description: Upgrade a rough or shallow prompt before running it by naming expert terms, neighboring fields, practitioner methods, raw sources, and external checks.
disable-model-invocation: true
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/reframe
    - https://github.com/cursor/plugins/tree/main/pstack/skills/sharpen
---

# Reframe

Upgrade the user's prompt before running it. Do not execute the task itself. Start from the user's own files, code, and description, not a summary. Run the pass that fits, or both when the prompt is both fuzzy and shallow.

## 1. Name it (when domain vocabulary is rough)

If the description could name more than one problem, list the 2 or 3 candidates first with the term that names each and the sign that tells them apart. Pick the likeliest one, say why, and continue with it.

1. **8 to 12 terms**, ranked by how much each changes what gets built. For each: plain-sentence meaning, what part of the user's description or code it names, one verified link to a real project/paper/system using it that way, and what it lets the user ask an agent for. Open every link and cut any citation you cannot confirm.
2. **2 or 3 neighboring fields** that solved the same shape of problem under other names: what carries over, where the analogy breaks, and which terms come back.
3. **What's missing:** what the user did not mention but should care about.

## 2. Deepen it (make the task deeper, not bigger)

Answer four questions before rewriting:
1. **Top practitioner move:** what an expert would do here that the user did not ask for.
2. **Rawest source material:** what primary source to start from instead of digested summaries.
3. **Specific methods and tools** they would use.
4. **External check:** what proves the result is right, other than the agent or the user.

## 3. Rewritten prompt

Rewrite the prompt using the new terms and methods, ready to hand to [`pmode`](../pmode/SKILL.md):
- Tell the agent to prototype any choice an experiment can settle and recommend an option from what it observed.
- Leave product or preference choices that no experiment can settle for the user to decide.
