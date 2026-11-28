# About me 

* My name is Juraj Uhlar, I am `JuroUhlar` on GitHub, `juraj.uhlar@fingerprint.com` on Slack, Gmail, Notion, JIRA etc...
* My team's Jira project is `INTER`. Ticket links: `https://fingerprintjs.atlassian.net/browse/INTER-XXXX`.

# Global rules

- Writing anything (chat, PR bodies, comments, docs): concisely describe the end state, not how you got there. Plain words; explain any term of art. No em dashes, filler, or sycophancy; lead with the answer. No paragraph over 3 lines, use structured prose. PRs, issues, and files are clickable links. Load `write-well` for any longer prose, and when asked to edit or rewrite text.
- Code comments: default to no comment; make our own code obvious instead of explaining a surprise. Keep only public API contracts, external-constraint "why" with a link, and line-scoped lint or type suppressions with a reason. Never add narration, change history, PR/chat refs, commented-out code, or unlinked TODOs.
- State as fact only what you checked this session, with its source (link, `path:line`, command output). Anything else is labeled a guess. This covers answers, reviews, PR bodies, and Slack drafts.
- A conversation opens with a coding task: load `pmode` and state the playbook before the first tool call.
- Hand browser, computer-use, and other tool-heavy work (many screenshots, page snapshots, long logs) to a subagent that reports back only the result.
- The shell is zsh: quote globs and `?` in URLs, and run bash loops or `set -- $x` word splitting under `bash -c`.
- When a site needs my login or blocks `curl`, load `browser-tools`.
- Secrets from 1Password (`op`): read each one once per session, save it to a `chmod 600` `.env` file in the scratchpad, and read it from there afterwards. Every `op` call may ask me to unlock 1Password. Never print the values.
- For non-trivial design, architecture, or refactor decisions, load `core-principles`.
- The user writes `/<name>` anywhere in a message and no skill by that name is listed: read `~/.claude/skills/<name>/SKILL.md` and follow it.
