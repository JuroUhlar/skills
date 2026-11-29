---
name: prototype-ui
description: Use when building or exploring a UI component or view where comparing several distinct visual or interaction options beats guessing one upfront, such as "prototype a toast", "show me a few options for the pricing card", or "try different layouts for X".
metadata:
  inspiration:
    - https://github.com/emilkowalski/skills/tree/main/skills/prototype
---

# Prototype UI variants

Build 3 to 5 genuinely different working versions of one UI piece behind an instant visual picker so the user can compare them live and promote the winner.

## Rules

- **Keep exploration isolated.** Never modify production code while exploring. Put variants in a temporary preview route (such as `/prototypes/<slug>`) or a standalone HTML file, and delete the prototype files once a winner is promoted unless the user asks to keep them.
- **Diverge on a named axis.** State each variant's axis before coding: layout, density, tone, motion, or interaction model. Three color tweaks of the same layout waste the picker.
- **Make every variant work.** Include real interactions, realistic product copy, plausible names and numbers, and project design tokens so each option looks shippable. Use `ease-out` on entrances, keep UI transitions under 300ms (modals, drawers, sheets, and toasts excepted), prefer `transform` and `opacity`, and respect `prefers-reduced-motion`.
- **Render one variant at full size in real context.** Show a toast over a page, a card beside siblings, or a button inside a form. Never judge UI as side-by-side thumbnails that distort spacing and scale.

## Workflow

### 1. Scope and inspect context

Prototype one UI piece per run. If the request spans a whole page or multi-component flow, narrow it to the highest-leverage piece, say why, and offer the rest as follow-up runs. Restate the brief in one sentence.

Inspect the project's stack, design tokens (colors, radii, spacing, typography, motion), product tone (playful consumer app vs dense operational tool), and surrounding container. With no existing project, build a single self-contained HTML file using neutral grays, one accent color, and the system font stack.

### 2. Propose distinct directions

Default to 3 variants (up to 5 when asked or when the design space is wide). Before coding, name each variant by direction ("Quiet", "Editorial", "Dense", never "Option A/B/C") and state its axis. If two variants converge while you build, drop one and tell the user; two distinct directions beat three padded ones.

### 3. Build the preview and neutral picker

Keep the picker visually separate from the UI under review (never restyle it with brand colors):

- Fixed translucent dark floating pill centered near the bottom edge (move to top-center if a variant occupies bottom-center, such as a toast stack or bottom sheet).
- Instant variant switching with zero transition on the previewed UI; remount the variant on switch so entrance animations replay.
- Include a replay button (`R`) only when at least one variant has motion worth re-triggering.
- Keyboard controls: `1` through `N` and Left/Right arrows switch variants; `R` replays. Ignore keys while focus is inside an input, textarea, select, or contenteditable element, or while a modifier key is held.
- Persist the active variant in the URL query string (`?v=2`) so reload keeps selection.

### 4. Verify and hand off

Run the preview and flip through every variant yourself. Confirm every variant renders, every interaction responds, and the console has zero errors. Screenshot each variant if browser tools are available.

Present an honest tradeoff table and stop for the user's choice:

| # | Variant | Axis | When it wins | What it costs |
| --- | --- | --- | --- | --- |
| 1 | Quiet | Minimal motion, borders over shadows | Daily-use tools where speed matters | Least memorable |
| 2 | Editorial | Large type, generous whitespace | Moments that deserve focus | Eats vertical space |

Never pre-pick a favorite in the table. If asked which you recommend, ground your answer in the product's tone and frequency of use. Close with the preview URL or file path and the keys to flip.

### 5. Promote or riff

- **Promote (`keep <variant>`):** move the chosen variant into its production location using project conventions, run project checks, and delete the prototype route or file unless asked to keep it. Optionally stress-test the promoted UI with [`break-ui`](../break-ui/SKILL.md).
- **Riff (`riff <variant>`):** keep the preview wrapper and run steps 2 through 4 again, diverging around the direction the user liked.
