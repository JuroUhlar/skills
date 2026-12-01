---
name: to-spec
description: Use when the user invokes to-spec or asks to write a spec from the current conversation.
disable-model-invocation: true
metadata:
  inspiration: https://github.com/mattpocock/skills/blob/main/skills/engineering/to-spec/SKILL.md
---

# To spec

Write down your shared understanding as a **spec**: the client-exposed interface and expected behavior, not a step-by-step implementation plan.

Do not run a new interview here. Synthesize only what this conversation and the codebase already settled, and omit any heading that would require inventing a new decision. If key alignment is still open, stop and run [`grill-me`](../grill-me/SKILL.md) first.

## Interface first

Sketch the public interfaces you will test at before writing the spec. Prefer existing interfaces and prefer the highest practical interface (ideally one).

Before finalizing the spec, check [Simplify by constraint or removal](../core-principles/SKILL.md#simplify-by-constraint-or-removal) and call out any small constraint or dropped requirement that cuts most of the complexity. Confirm those interfaces with the user, then write the spec.

## Spec sections

Use the project's domain vocabulary (from `GLOSSARY.md` if present) and invent nothing just to fill a heading.

- **Problem:** describe the problem from the user's perspective.
- **Interface:** list what a caller can do (APIs, types, events, CLI commands, or UI contracts), not how the module is built internally.
- **Behavior:** list numbered observable outcomes covering real branches (success, failure, empty input, auth, and idempotency), dropping stories nobody asked for:
  ```
  1. As a <actor>, I want <capability>, so that <reason>
  ```
- **Decisions:** state only constraints that fix the interface or behavior: invariants (rules that must always hold), error shapes, or compatibility, with no file paths or build order. Keep a prototype snippet only when it expresses a decision more clearly than prose (such as a schema, type shape, or state machine).
- **Out of scope:** list what you explicitly refused to include. An empty list means boundaries were not drawn.

## BAD vs GOOD

BAD (implementation plan):
`Add src/billing/Balance.ts, then a React query hook, then wire the nav.`

GOOD (interface and behavior):
`GET /accounts` returns `{ id, available }` for the signed-in user. Hidden accounts are omitted.

## Next

Offer to split the spec with [`to-tickets`](../to-tickets/SKILL.md) if it does not fit in one session, or to build it with [`tdd`](../tdd/SKILL.md) at the spec's interfaces.
