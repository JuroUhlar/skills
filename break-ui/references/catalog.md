# Worst-case data catalog

Realistic inputs that expose UI layout, formatting, and state bugs. Pick the rows matching each rendered field. Always use `example.com`, `example.org`, or `.test` domains so fixtures never hit real inboxes or sites.

## People and names

| Value | What it tests |
| --- | --- |
| `Aleksandra Wiśniewska-Kowalczyk` | Long hyphenated name with diacritics wrapping across lines |
| `Christopher Alexander Montgomery III` | Suffixes that break naive first+last initials (`CI`) |
| `Jo` / `J` | Very short names and tiny click targets |
| `Đặng Thị Ngọc Hân` | Stacked Vietnamese diacritics clipped by tight `line-height` |
| `王秀英` | CJK with no spaces (breaks word-based initials and wrapping) |
| `نور الهدى عبد الرحمن` | RTL text needing `dir="auto"` so icons and punctuation align |
| `Seán O'Brien-Ó Súilleabháin` | Apostrophes, accents, search, and escaping |
| `dana` | Lowercase input that should still produce uppercase initials |
| `🦊 Fox` / `👩🏽‍💻 Priya` | Leading surrogate-pair and ZWJ emoji sliced by `.charAt(0)` or `.slice()` |
| `  Sam   Lee ` | Leading, trailing, and repeated spaces |
| *(missing)* | Email-only user with no display name |

## Emails, URLs, and identifiers

Strings with no spaces that force overflow if wrapping is missing:

| Value | What it tests |
| --- | --- |
| `bartholomew.fitzgerald@northwind-industries-holdings.example.com` | Long unbreakable email pushing trailing actions off-row |
| `a@b.test` | Very short email making fixed layouts look empty |
| `first.last+billing-notifications@example.com` | Plus-addressing validation and meaningful suffix truncation |
| `https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved` | Long URL where end-truncation hides the distinguishing end |
| `9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f` | UUID width and middle-truncation |
| `Q3 Board Deck FINAL (revised) v12 [approved by legal].pdf` | Filename where end-truncation hides version and extension |
| `IMG_20250914_183022_HDR_portrait_edited_edited.HEIC` | Unbreakable camera filename |

## Labels, titles, and data-driven copy

| Value | What it tests |
| --- | --- |
| `Senior Product Design Engineer, Platform Infrastructure` | Multi-line secondary metadata |
| `Invitation expired 12 days ago` | Long status badge wrapping or squeezing neighbors |
| `Benachrichtigungseinstellungen` | 30-character unbreakable compound word |
| `Paramètres de confidentialité et de sécurité` | ~30% translation expansion on buttons and labels |
| 12 tags on one item, plus `customer-feedback-from-enterprise-onboarding` | Tag wall overflow (`+N` summary) and single tag wider than container |
| `""` / `"   "` | Blank title causing zero-height rows |
| `<script>alert(1)</script>`, `&amp;`, `**bold**` | Double-escaping or accidental HTML/Markdown rendering |
| Multi-line text with embedded newlines and a 2,000-char description | Single-line height blowup, clamping, and expand controls |

## Numbers and currency

| Value | What it tests |
| --- | --- |
| `0` and `1` | Empty/zero states, division by zero, singular/plural (`"1 members"`) |
| `1284` and `1000000` | Thousands separators (`1,284`) and compact counts (`1M`) |
| `12345678.9` and `-42.5` | Currency width overflow and negative formatting |
| `0.1 + 0.2` (`0.30000000000000004`) | Unrounded floating-point display |
| `142%` and `-3%` | Progress bars and meters out of `[0, 100]` bounds |
| `null`, `undefined`, `NaN` | Literal `"NaN"` or `"undefined"` rendered to users |
| Rapidly changing values (`99` to `100`) | Layout jitter without `tabular-nums` |

## Collections, time, media, and states

- **Collections:** `0` items (empty state), `1` item (single-card grid and `"1 of 1"`), exact page size vs page size + 1 (off-by-one pagination), `1,000+` unpaginated rows (scroll jank), one item 10x taller than its neighbors, and duplicate names.
- **Time:** now (`"just now"`, not `"0 seconds ago"`), 12 days ago vs 3 years ago, future date (`"in 3 days"`, not `"-3 days ago"`), Unix epoch (`1970-01-01`), midnight across timezones (`2025-12-31T23:30:00-08:00`), and 1,284-hour durations.
- **Media:** 404 avatar URL, missing avatar, 4000x200 wide panorama, 200x4000 tall image, dark transparent logo in dark mode, and slow-loading image layout shift.
- **States:** loading skeleton parity, raw API error leaks, partial optional fields across rows, all enum badges rendered together, disabled no-permission actions, and the current user appearing in a list.
- **Environment:** 320px viewport, 280px sidebar column, 2560px ultrawide, 200% zoom, dark mode, `dir="rtl"`, and touch devices where hover-only actions are unreachable.
