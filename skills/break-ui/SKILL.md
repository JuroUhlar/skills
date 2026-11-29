---
name: break-ui
description: Use when asked to stress-test a UI component or screen with worst-case data, find layout or formatting edge cases, or try breaking a view with extreme inputs, missing fields, or huge lists.
metadata:
  inspiration:
    - https://github.com/emilkowalski/skills/tree/main/skills/break-ui
---

# Break UI

Stress-test UI built against neat demo data by feeding it realistic worst-case data through its real data boundary, then report every break before fixing.

## Resilient UI checklist

A resilient component holds up across all of these under production data:

1. **Fixed elements hold their shape:** avatars, icons, badges, and trailing actions never squish or get pushed off-row.
2. **Long strings break deliberately:** flex/grid text columns can shrink (`min-width: 0` or `minmax(0, 1fr)`), unbreakable strings wrap cleanly (`overflow-wrap: anywhere`), and each long field chooses wrap, end-truncate (with access to the full value), middle-truncate, or clamp.
3. **Counts, dates, and plurals format cleanly:** locale-aware formatting, correct singular/plural wording (`"1 member"`, not `"1 members"`), and `tabular-nums` on live or columnar numbers.
4. **Edge cardinalities and missing fields work:** zero items, one item, missing optional fields, broken images, and 1,000+ unpaginated rows all render cleanly.
5. **User text is escaped and readable:** raw HTML/Markdown characters display as literal text, and diacritics, emoji, CJK, and RTL text are not clipped or sliced mid-character.
6. **Real environments hold up:** works at the real container width, 320px, widest supported layout, 200% zoom, and dark mode or `dir="rtl"` if supported.

## Choose the mode

- **Targeted check:** you are checking one component or a PR diff. Map rendered fields, build or run a worst-case fixture (or inspect styles if no browser is available), report findings in chat, and fix only what the user approves.
- **Full screen audit:** you are auditing a whole screen or flow. Cross-check every rendered field against backend/schema limits, verify across widths and zoom, and optionally wire a dev-only browser toggle (`Demo / Worst case / Empty / One / 1,000 rows`, persisted via `?data=worst`) if the user wants to flip states interactively.

## Rules

- **Use plausible or schema-backed values, never gibberish.** Real users have hyphenated names, long domains, one-letter names, and missing roles. Never use `"aaaaaaaaaa"` unless the backend schema genuinely allows it. If a field has no validation or DB limit, report "no limit found" as a finding.
- **Change the data, not the component.** Feed worst-case values through the same prop, fixture, mock, or API stub the demo data uses. Never edit markup or CSS to simulate a failure.
- **Mix edge cases across one realistic dataset.** Spread different breaks across the first visible rows (long name in row 1, long email in row 2, one-letter name and missing role in row 3) instead of stacking everything into one row.
- **Never ship dev toggles.** Gate any interactive data switcher behind dev mode or a prototype route.
- **Report before fixing.** Some breaks are product calls (truncate vs wrap, paginate vs virtualize). Stop after reporting unless the user asks to fix upfront (`+ fix`, `fix all`, or `fix 1, 3`).

## Workflow

### 1. Map fields and limits

List every value the component renders (including headers, counts, badges, timestamps, tooltips, avatars, and list length) with its source, type, optionality, and actual limit from validation schemas, DB migrations, API types, and form `maxLength`. Flag mismatches where a form caps input shorter than the backend accepts, since imports or API calls will send longer values.

### 2. Build the worst-case fixture

Load [`references/catalog.md`](references/catalog.md) and assemble one worst-case fixture matching the demo data's exact shape and types. Also cover separate cardinality states that do not fit one dataset: **Empty** (0 items), **One** (count = 1), and **Huge** (1,000+ rows if unpaginated).

### 3. Inspect and diagnose

Inspect at the component's real container width, 320px, widest supported width, 200% zoom, and dark mode / `dir="rtl"` if supported. State clearly which findings you verified visually in a browser and which you inferred from code and CSS.

Non-obvious failure traps to watch for:

- **Flex/grid shrinkage traps:** missing `min-width: 0` on text columns, missing `flex-shrink: 0` on avatars/badges/trailing actions, or `align-items: center` leaving an avatar adrift next to a 3-line wrapped name (use `flex-start` once text wraps).
- **Bad text breaking:** `word-break: break-all` splitting normal words mid-word (use `overflow-wrap: anywhere` instead), or tight `line-height` with `overflow: hidden` clipping stacked diacritics.
- **Naive initials:** `.split(' ')[0][0]` breaks on suffixes (`Montgomery III` gives `CI`), CJK without spaces, and leading emoji (`🦊` slices half a surrogate pair). Use `Intl.Segmenter`, skip suffixes, and keep a fallback icon.
- **Missing optional fields:** orphaned dashes (`-`) or blank gaps when an optional field is absent.
- **Unreachable hover actions:** row menus that appear only on hover fail on touch devices.

Choose text handling per field, not globally:

- **Wrap** text needed in full to identify an item (names, detail titles).
- **End-truncate** secondary metadata where the start carries meaning (roles, previews), paired with a tooltip or detail view for the full value.
- **Middle-truncate** strings that differ at the end (versioned filenames, paths, hashes, shared-domain emails).
- **Clamp** multi-line card previews (`line-clamp-2`) to keep card heights consistent.
- **Never truncate** numbers, amounts, or dates users compare.

### 4. Report and wait

Present three sections and stop:

1. **What broke:** sorted **Broken** (unreadable, unreachable, wrong data), **Ugly** (visibly misaligned or squished), then **Fragile** (no limit or fallback). Include field, triggering value, symptom, proposed fix, and `file:line`.
2. **Decisions for you:** breaks with more than one valid UX answer, each with a one-line recommendation.
3. **What held up:** worst cases the component already handles, proving what was tested and what not to touch.

### 5. Fix on request

Apply only approved fixes using project conventions and tokens. Re-verify every state including **Demo** so worst-case fixes do not regress the normal view. Keep the worst-case fixture (without any dev toggle) as a regression fixture unless asked to remove it.
