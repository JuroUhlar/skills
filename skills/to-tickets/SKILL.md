---
name: to-tickets
description: Use when the user invokes to-tickets or asks to break a spec or plan into tickets.
disable-model-invocation: true
metadata:
  inspiration: https://github.com/mattpocock/skills/blob/main/skills/engineering/to-tickets/SKILL.md
---

# To tickets

Break a spec, plan, or conversation into **tickets**. Unless the user specifically asks for horizontal layers, build in vertical slices: each ticket is a thin, complete path through every layer that you can verify and demo on its own and finish in one fresh session.

Do not invent product decisions. If alignment is still open, stop and run [`grill-me`](../grill-me/SKILL.md). If the whole change fits in one session, do not split it into tickets.

Every ticket delivers observable behavior at the spec's interfaces.

## Vertical slices, not layers

Each ticket ships one narrow feature path (data, API, UI, and tests), not one technical layer. You must be able to answer "What can I demo when this ticket is done?" with a user-visible behavior; if you cannot, the ticket is horizontal and you should merge it with another slice.

Land a pre-factoring ticket first when restructuring makes the feature slices much simpler.

- **Wide refactor exception:** a mechanical change with a huge blast radius (such as renaming a database column or retyping a shared symbol) cannot land as a single vertical slice. Sequence it as three phases: expand (add the new form beside the old), migrate (move callers in small green batches), and contract (delete the old form).

## Blocking edges

List every ticket that must finish before a ticket can start. Any ticket with no unfinished blockers is ready to start now.

## Confirm before writing

Present a numbered draft list first, giving each ticket's title, blockers, and what it delivers. Ask the user whether the slices are too coarse or too fine, whether any dependencies are missing or unnecessary, and whether to merge or split anything.

The most common mistake is creating too many small tickets. Iterate until the user approves, then write the full tickets.

## Ticket format

Use the project's domain vocabulary (from `GLOSSARY.md` if present) and leave out file paths. Include a prototype snippet only when it defines a decision more clearly than prose.

- **What to build:** end-to-end behavior from the user's side, not a list of technical layers.
- **Blocked by:** prerequisite tickets, or none.
- **Acceptance criteria:** checks that fail at the starting commit and pass when this ticket is done. If a criterion already passes before you start, or requires another ticket to pass, rewrite it.

## BAD vs GOOD

BAD (horizontal):
`Ticket 1: schema. Ticket 2: API. Ticket 3: UI.`

GOOD (vertical):
`Ticket 1: signed-in user sees { id, available } for one account. Ticket 2: hidden accounts are omitted.`

## Next

Offer to build the tickets with [`tdd`](../tdd/SKILL.md), one at a time, starting with a ticket that has no unfinished blockers. For several independent tickets, also offer [`orchestrator`](../orchestrator/SKILL.md) to hand each ticket to a fresh sub-agent.
