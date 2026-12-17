# Supply-chain guardrails reference

Enforce automated checks on dependencies, CI workflows, release pipelines, and deployed artifacts so compromised code cannot reach production or customer environments.

## Package managers and dependencies

- **Release cooldown:** hold newly published package versions for several days (for example, 72 hours or 7 days) so compromised releases can be yanked before CI installs them. Set `minimumReleaseAge` (in minutes) in `pnpm-workspace.yaml`, Renovate `minimumReleaseAge`, or Dependabot `cooldown`. Exclude the repo's own packages with `minimumReleaseAgeExclude` so monorepos do not block themselves, and allow security-fix updates to bypass the cooldown.
- **Blocked install scripts:** block dependency lifecycle scripts by default and allowlist only packages that require native builds. pnpm 10 and later block lifecycle scripts by default; allowlist exceptions with `onlyBuiltDependencies` (pnpm 10) or `allowBuilds` (pnpm 11), and verify which key the installed pnpm version reads. For npm, set `ignore-scripts=true` in `.npmrc`; for Yarn Berry, set `enableScripts: false`.
- **Pinned package manager and lockfiles:** pin the exact package manager version and integrity hash (via `packageManager`, `devEngines.packageManager`, or a pinned `pnpm/action-setup` version) and enforce lockfile-only installs in CI (`pnpm install --frozen-lockfile`, `npm ci`, or `yarn install --immutable`).
- **Minimal runtime dependencies:** audit and reduce runtime `dependencies` in published libraries and code deployed into customer environments (move build or test tools to `devDependencies`, remove unused or trivial helper packages). Guard against regressions with a zero-dependency CI check where feasible, or a `warn`-level diff check on newly added dependencies (such as Fallow's `added-dependency`). Keep well-maintained libraries for cryptography, auth, and complex parsers instead of hand-rolling them.

## GitHub Actions workflows

Run [zizmor](https://github.com/zizmorcore/zizmor) or an equivalent workflow scanner in CI on every workflow file, and enable GitHub's organization or repository SHA-pinning policy when available:

- **Full commit SHA pinning:** pin all actions and reusable workflows (third-party, `actions/*`, and organization-internal) to full 40-character commit SHAs, with the version tag in a trailing comment for Renovate or Dependabot. Avoid mutable major-version tags (`@v1`), especially on shared release workflows.
- **Least-privilege permissions:** declare a top-level `permissions: {}` or read-only default and grant write permissions only on the specific job that needs them.
- **Checkout credentials:** set `persist-credentials: false` on `actions/checkout` unless a later step pushes git changes.
- **Template injection:** pass untrusted GitHub context values (`github.event.*`, `github.head_ref`, `inputs.*`, PR titles, branch names) through `env:` variables instead of interpolating `${{ ... }}` directly inside `run:` scripts.
- **Untrusted PR triggers and cache isolation:** avoid checking out or executing PR code inside privileged `pull_request_target` or `workflow_run` workflows, and keep shared Actions caches from feeding into release jobs.

## Release and publish pipelines

- **Separate build from publish:** build and test artifacts in a job with no publish credentials, then pass the prebuilt artifact to a minimal publish job that runs no dependency installs. Publish the prebuilt tarball directly or pass `--ignore-scripts` so package lifecycle hooks (`prepublishOnly`, `prepack`, `prepare`) cannot execute during publish.
- **No floating tool installs in release jobs:** avoid `npm i -g`, `pnpm i -g`, or unpinned `curl | sh` commands inside jobs that hold publish credentials or OIDC permissions. Pin release tools in the repo lockfile or use a pinned runtime version (for example, a pinned `actions/setup-node` Node version that ships a recent enough npm CLI).
- **Short-lived OIDC credentials:** use registry OIDC Trusted Publishing instead of static tokens (`NPM_AUTH_TOKEN`, `PYPI_TOKEN`), and use OIDC role assumption for cloud deploys (such as AWS IAM). Grant `id-token: write` only on the publish or deploy job, and delete legacy static tokens after migrating.
- **Explicit secrets:** pass only the secrets a reusable workflow requires instead of using `secrets: inherit`.
- **Runner egress restrictions:** restrict outbound network access on release jobs (for example with StepSecurity Harden-Runner) to only the registries and endpoints the release needs. Run in audit mode first to collect legitimate endpoints before enabling block mode.

## Deployed and auto-updated artifacts

- **Immutable versioned paths:** publish versioned artifact paths instead of overwriting mutable `latest` keys or unversioned URLs that downstream systems auto-update from.
- **Integrity verification:** verify cryptographic signatures or pinned SHA-256 checksums before deploying a downloaded release asset to production or customer infrastructure.