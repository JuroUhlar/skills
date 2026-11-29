# Fallow reference

[Fallow](https://github.com/fallow-rs/fallow) complements a linter and type checker in JavaScript and TypeScript repos. It adds diff-scoped checks, unused-code detection, custom banned-import and banned-call rules, and folder-level import boundaries.

## What Fallow catches beyond linters

- **Diff checks (`fallow audit --base origin/main`):** catches mistakes that only exist as a change:
  - `weakened-tests`: new `it.skip` or `.only`, or removed tests.
  - `test-only-branch`: test environment checks such as `if (process.env.VITEST)` inside production code.
  - `added-suppression` and `added-dependency`: set these to `warn`, not `error`, because new dependencies and justified suppressions are often valid and failing CI makes teams ignore the check.
- **Dead code (`fallow dead-code`):** replaces `knip` and also catches exports used only within their own file.
- **Rule packs (`banned-import`, `banned-call`):** enforces single-owner boundaries with an error message that names the replacement (for example, "only `src/check/http.ts` may call `fetch`; use `fetchWithHostLimit()`").
- **Boundaries:** enforces allowed import directions between folder zones.

## Setup notes

- Use `.fallowrc.jsonc` so every non-obvious choice carries a short comment explaining why it is there.
- Name the package script something like `check:fallow`, not `audit`, because `pnpm audit` and `npm audit` run vulnerability scans.
- Check out full git history in CI (`fetch-depth: 0`) so `origin/main` exists for `fallow audit --base origin/main`.
- Set `policy-violation` to `"error"`. Otherwise rule packs only emit warnings and CI still passes.

## Gotchas

- **Unzoned folders bypass boundaries:** assign every folder in the repo to a zone. Fallow does not restrict imports into files that belong to no zone, so a rule like "report may only import shared" silently allows imports into an unzoned folder until that folder gets a zone.
- **Base-branch rule packs:** `fallow audit` analyzes the base branch using the current config, so a PR that introduces a new rule pack fails with "failed to read rule pack". Set `audit.gate` to `"all"` when `dead-code` already requires zero findings.
- **Nothing to run:** `fallow audit` refuses to run when `dead-code`, `health`, and `dupes` are all turned off.
- **Duplicate complexity rules:** Fallow and `eslint-plugin-sonarjs` calculate cognitive complexity differently, so enable complexity checks in only one tool.
