---
name: jev
description: Use when filtering, ranking, classifying, deduplicating, or screening a large batch of items (roughly 30 or more Slack threads, Jira tickets, Notion pages, feedback notes, issues, docs, or screenshots), or when the user asks to use Jev. Skip for small sets where direct reading or grep is enough.
metadata:
  inspiration:
    - https://github.com/typesafe-ai/skills/blob/main/skills/typesafe-ai/SKILL.md
---

# Jev batch judgment tool

Use [Jev](https://docs.typesafe.ai/introduction.md) (`POST https://api.typesafe.ai/v1/systemone`, model `jev-latest`) as a cheap, fast first pass over large datasets before reading the shortlist yourself. Jev does not generate text; it returns calibrated probabilities for typed questions (`noul`, `score`, `choice`, `box`) at $0.042 per million input tokens (output tokens are free).

## When to use and skip

Use Jev when you have dozens to thousands of items and need semantic judgment across all of them:
- Screening or re-ranking fetched Slack threads, Jira tickets, Notion pages, Productboard feedback, GitHub issues, or search hits.
- Auditing a whole doc tree, test suite, or PR list against a checklist.
- Tagging items into a taxonomy, deduplicating candidate pairs across sources, verifying citations against source passages, or triaging batches of screenshots.

Skip Jev when direct reading, `grep`, or a script can answer the question:
- Under ~30 short items, read them directly.
- Never ask Jev to count, do arithmetic, compare dates, or generate text. Compute counts, dates, and filters in code first and pass only clean fields in `state`.

## Privacy and approval

`api.typesafe.ai` is a third-party API, so protect private and customer data before every live call:
- Put PII, customer names, emails, subscription IDs, URLs, and source metadata in `meta` (which the script never sends) and redact customer-identifying details from `state`.
- Ask the user for approval before sending unredacted internal, private, or customer data, naming the source and what could leak.
- Skip asking for permission on routine cost or runtime once data is redacted or public. Validate every batch with `--dry-run` first, and ask only if the estimated bill is unusually high (for example, over `$1`).

## Workflow

1. **Prepare `items.jsonl`** in a temporary folder outside the repo (for example `/tmp/jev-<task>/items.jsonl`). Write one JSON object per line with `id`, `state`, and optional `meta` (links, titles, timestamps, and customer names copied to results but never sent to Jev) and optional `assets` for images:
   ```json
   {"id":"INTER-123","state":{"title":"SSO login loops","body":"..."},"meta":{"url":"https://..."}}
   ```
   For images, put a placeholder string in `state` and point `assets` at the local file (`png`, `jpg`, or `jpeg`):
   ```json
   {"id":"shot-1","state":{"screenshot":"img_1"},"assets":{"img_1":{"type":"image","path":"/tmp/shot-1.png"}}}
   ```
2. **Write `questions.json`** mapping your question IDs to Jev questions. Bundle all questions that share the same item state into one file so Jev reads each item once.
3. **Validate with `--dry-run`**:
   ```sh
   node ~/.agents/skills/jev/scripts/jev-batch.ts \
     --items /tmp/jev-task/items.jsonl \
     --questions /tmp/jev-task/questions.json \
     --out /tmp/jev-task/results.jsonl \
     --dry-run
   ```
   Check the [Privacy and approval](#privacy-and-approval) rule before continuing to live calls.
4. **Run a 5 to 10 item pilot first** with `--limit 10` (plus `--sort <qid>` to inspect top hits). Read individual answers against the raw items to verify the questions match your intent. If you change `questions.json`, delete `results.jsonl` before rerunning; otherwise the script resumes and skips completed IDs.
5. **Run the full batch** by dropping `--limit`. Inspect the shortlist with `--summarize --out results.jsonl --sort <qid> --min <threshold> --top 25`, then read the top raw items yourself before drawing conclusions.

## Question types

Pick the question type that fits the judgment:

- **`noul` (yes/no probability, 0 to 1):** Best for relevance screening, checklists, and multi-label tagging (use one `noul` per tag when more than one can apply). Optional `criteria: {"true": "...", "false": "..."}` clarifies subtle boundaries. Start with `>= 0.7` for yes, `<= 0.3` for no, and inspect `0.3..0.7` manually.
  ```json
  {"relevant": {"type": "noul", "instructions": "Does this report an SSO or session-timeout problem?"}}
  ```
- **`score` (ordered rubric, 2 to 10 levels):** Best for ranking on a spectrum (relevance, severity, quality). Describe each level as a concrete situation, not a number or relative phrase ("worse than the previous level"). Jev evaluates each level on its own.
  ```json
  {
    "severity": {
      "type": "score",
      "instructions": "How severe is the customer impact?",
      "criteria": [
        "Cosmetic or minor annoyance with no workflow impact",
        "Degraded feature with a clear workaround",
        "Blocking workflow with no workaround"
      ]
    }
  }
  ```
- **`choice` (single option from up to 255 named options):** Best for mutually exclusive buckets. Use descriptive option keys (`auth`, `billing`), not `A`/`B`/`1`/`2`. When nothing may fit, pair the `choice` with a companion `noul` ("Does this item fit any listed theme?") instead of relying only on an `other` option.
  ```json
  {
    "theme": {
      "type": "choice",
      "instructions": "Which product area is this feedback about?",
      "criteria": {
        "sso": "SAML, OIDC, Okta, or enterprise login",
        "billing": "Invoices, plans, seats, or payments"
      }
    }
  }
  ```
- **`box` (bounding box on an image, experimental):** Returns `top`, `bottom`, `left`, `right` fractions (0 to 1). Takes no `criteria`. Always pair with a `noul` asking whether the target is visible, because `box` always returns coordinates even when nothing is there. The script sends `TypeSafe-Danger-Zone-Images: true` automatically when items have `assets` or questions use `box`.

## Writing reliable state and questions

- **Apply the human test:** Send what a person needs to answer at a glance (author names, thread context, plain text instead of raw Slack IDs or markup) and strip unrelated fields that distract Jev.
- **One judgment per question:** Split compound conditions ("angry and asking for a refund") into separate questions and combine their answers in code.
- **Keep questions literal:** State exact inclusion and boundary cases in `instructions` and `criteria`. Phrase `noul` questions so `true` means yes, with no double negatives.
- **Check context limits:** Default limits are 64k tokens per request and 32k per question. Pass `--long-context` (262k tokens) only when individual items exceed the default, because long context is slower and less accurate.
- **Check live docs if needed:** For advanced options (structured criteria, multipart images, model changes), fetch `https://docs.typesafe.ai/llms.txt`.

## Setup and failures

- **API key:** `jev-batch.ts` reads `TYPESAFE_API_KEY` from the shell first, then `skills/jev/.env.local`, then `~/.agents/skills/.local.env` (with a read-only fallback to `perf-review/.env.local` if present). Never print the key value.
- **401, 402, or 403:** The script stops immediately so it does not burn retries. Ask the user to check `TYPESAFE_API_KEY` or account credit at `https://console.typesafe.ai/keys`.
- **429, 529, or 5xx:** The script retries with backoff and respects `Retry-After`. Lower `--concurrency` (default 8) if rate limits persist.
- **Partial runs:** The script appends each completed item to `--out` immediately. Rerun the exact command to retry failed items without re-paying for completed ones.
