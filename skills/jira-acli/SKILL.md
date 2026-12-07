---
name: jira-acli
description: Use when creating or editing Jira work items with acli, especially when writing formatted descriptions.
---

# Jira with acli

- Pass formatted descriptions to `acli jira workitem create` and `acli jira workitem edit` as Atlassian Document Format (ADF) JSON via `--description-file`, never Markdown. Passing Markdown saves literal heading, bold, and link syntax as plain text.
- Generate the ADF JSON (`type: "doc"`, `version: 1`, with `heading`, `paragraph`, `bulletList`, and `strong`, `code`, or `link` marks) from a short script so escaping stays valid, then confirm the saved structure with `acli jira workitem view <KEY> --fields description --json`.
