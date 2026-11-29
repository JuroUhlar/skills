# Claude Code installation

[`setup/install.sh`](setup/install.sh) wires this repo into Claude Code wherever the skills are copied or symlinked instead of installed as the plugin. It is idempotent: rerun it after pulling changes or adding, renaming, or removing skills. It:

- Symlinks each skill in `skills/` into `~/.agents/skills/<name>` (and prunes stale links pointing into this repo) on local machines, leaving local-only folders (`fp-*`, `scrawl/`, `synced/`, `.local.env`) untouched.
- Registers the skills' hooks in `settings.json`. Hooks in skill folders only load through the plugin.
- Imports [`setup/CLAUDE.md`](setup/CLAUDE.md) into `~/.claude/CLAUDE.md` (via `@` import) and syncs it into `~/.codex/AGENTS.md` (inside a fenced block) when Codex is installed. These are rules that skill descriptions alone don't trigger.
- Writes the subagent roles in [`agents/`](agents/README.md) to `~/.claude/agents`, and to `~/.codex/agents` if Codex is installed.
- Sets `CLAUDE_CODE_SUBAGENT_MODEL` to the mid-tier model, so subagents without their own model (such as built-in `general-purpose`) do not run on the main model.
- Disables claude.ai-synced plugins (`<name>@synced`) that duplicate a skill here.
- If GitHub Copilot CLI is installed (`~/.copilot` exists), gives it the same rules, hooks, and subagent roles. Copilot already reads the skills from `~/.agents/skills`:
  - Symlinks `setup/CLAUDE.md` to `~/.copilot/instructions/juraj-skills.instructions.md`.
  - Writes the hooks to `~/.copilot/hooks/juraj-skills.json`. Copilot accepts the Claude hook format.
  - Writes the roles to `~/.copilot/agents/*.agent.md` pinned to `gemini-4-neon`, and sets that as the default model in `~/.copilot/settings.json`. Copilot is used only for Gemini Neon.

## Local

Clone this repo anywhere (for example `~/Documents/Code/skills`), keep `~/.claude/skills` symlinked to `~/.agents/skills`, and run:

```bash
~/Documents/Code/skills/setup/install.sh
```

`install.sh` creates per-skill symlinks in `~/.agents/skills/` pointing at `skills/*` and removes stale ones after a rename or delete.

## Cloud

Setup script for Claude Code cloud environments (claude.ai/code). Paste it into the environment's setup script field. After changing it here, update it in Claude Code and bump `rev` so the environment rebuilds.

```bash
#!/bin/bash
set -euo pipefail

# rev: 6  (bump to force a rebuild after pushing skill changes)
SK_DIR="/opt/juraj-skills"

git clone --depth 1 https://github.com/JuroUhlar/skills "$SK_DIR"

mkdir -p ~/.claude/skills
for d in "$SK_DIR"/skills/*/; do
  [ -f "$d/SKILL.md" ] && cp -r "${d%/}" ~/.claude/skills/
done

command -v jq >/dev/null || { apt-get update -qq && apt-get install -y -qq jq; }
"$SK_DIR/setup/install.sh"
```

## What needs it

- The hooks in `skills/*/hooks/` need `jq`.
