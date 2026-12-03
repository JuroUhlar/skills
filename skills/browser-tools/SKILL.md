---
name: browser-tools
description: Use before the first browser tool call (browse, chrome-devtools, or the harness's built-in browser), and when a site needs the user's login or blocks curl.
---

# Browser tools

## Pick the tool by job

- **Built-in browser of the harness**: check something yourself (public site, local dev server) without the user's logins.
- **`browse` MCP**: do tasks on real sites as the user, with their logins and lent tabs, handoff for login, 2FA or payment, and recordings. It hides common automation signals (`navigator.webdriver`, the DevTools `Runtime.enable` leak) and types and moves the mouse like a person, but Chrome's debugging bar stays visible. Dismissing that bar disconnects every tab.
- **`chrome-devtools` MCP**: when you need to debug deeper: console, network, performance traces, Lighthouse, CSS, device emulation.

A site that blocks `curl` (e.g., npmjs.com returns 403 or an empty page): open it in a browser. Don't guess what it shows.

## Chrome profiles for `browse`

Call `browse-status` to see connected browser IDs instead of guessing or hardcoding one. The browser marked `default: true` is the work profile (used automatically when you omit `browser`); pass another connected ID only when targeting a different profile such as personal.

## Delegating

Hand tool-heavy browser work (screenshots, page snapshots, multi-step UI flows, or long logs) to a subagent that reports back only the result. A quick cookie-backed API fetch in `browse-execute` can stay in the main thread. A subagent's `handoff()` shows only in Chrome, never in chat. Before delegating work behind a login, check for the login wall and tell the user in chat what they'll need to do.
