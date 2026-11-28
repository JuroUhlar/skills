---
name: show-me
description: Use when the user invokes show-me or asks to see the current topic as a diagram, code-shape sketch, or visual explanation.
disable-model-invocation: true
metadata:
  inspiration:
    - https://github.com/humanlayer/skills/tree/main/plugins/show-me/skills/show-me
---

# Show me

Explain the current topic visually. Skip preamble, keep prose brief, and pick the smallest format that answers the question.

## In chat / Markdown (default for small, static views)

- **Pseudocode:** logic or algorithms.
- **Worked-example trace:** pipelines and data transforms, showing one concrete input mutating stage by stage (`raw -> parsed -> enriched -> stored`).
- **Decision matrix / truth table:** routing, permissions, or branching rules (rows = input states, columns = handler or outcome) to expose overlaps and missing cases.
- **Call tree / component tree / shallow file tree:** runtime control flow, UI hierarchy (with state and module boundaries), or file responsibilities.
- **ASCII box diagram:** small (<= 5 boxes) linear or layered topologies (pipelines, trust boundaries). Switch to HTML/SVG once arrows cross.
- **Mermaid (`sequenceDiagram`, `stateDiagram-v2`, `erDiagram`):** protocols, small state machines, and schemas (avoid > ~8 nodes).
- **`diff` vs full block:** use `diff` for focused changes to an existing shape; use a full block when most of it is new or diff markers hide ownership or order.

## Self-contained HTML / SVG (dense architecture, dynamics, or UI)

Use one standalone HTML file when static Markdown flattens the key insight:
- **Interactive architecture / blast-radius map:** group boxes by ownership or trust boundary, label arrows with protocol and payload, and let clicking a node highlight its upstream/downstream path or expand internals.
- **Step-through state scrubber:** `Prev`/`Next` or event buttons (`timeout`, `retry`, `concurrent write`) that mutate state, queues, or timelines step by step.
- **Before/After or Option A/B/C toggle:** flip states or designs in place so structural differences stand out.
- **Proportional waterfall / flamebar:** draw latency, token budgets, or startup stages to scale.
- **Live parameter sandbox:** 2 or 3 sliders/toggles to explore rate limits, backoff curves, scoring rules, or UI layouts.
- **Visual UI mockup / infographic / slide deck:** match product colors, type, spacing, and real labels; support desktop and mobile.

Show it via the harness's inline HTML preview tool if available; otherwise save to `/tmp/show-me-{slug}.html` and open it with `open /tmp/show-me-{slug}.html`.

Place each visual beside the short text it supports. Keep only the nodes, calls, props, states, and boundaries needed for the current question.
