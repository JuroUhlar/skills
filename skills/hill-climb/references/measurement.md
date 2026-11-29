# Measurement and profiling by workload

Pick the section matching what you are optimizing.

## Deterministic size and work counts (bundle size, asset size, queries)

Deterministic metrics produce the exact same number on repeated runs, so skip A/A noise baselines and statistical tests.

- **Measure what consumers actually pay:** for JS/TS SDKs and Workers/Lambda bundles, measure gzipped or brotli size of a realistic tree-shaken consumer import, not only raw `dist/` bytes.
- **Profile with a breakdown tool:** use a bundle analyzer, metafile treemap (for example `esbuild --metafile`), or dependency graph to rank the biggest modules, duplicate packages, and side-effectful imports blocking tree-shaking.
- **Check guards carefully:** verify exported types, entry points, runtime exports, and tree-shaking annotations (`sideEffects`) still work for real consumers.

## Local runtime and memory (CLIs, servers, parsers, tests)

Wall time is noisy, so compare versions fairly:

- **Use the production build and right cache state:** time what users actually run, with cold or warm caches matching their scenario.
- **Interleave arms:** run the base and candidate versions alternating in one benchmark run (for example via `hyperfine` with `-N` to skip shell startup, using separate `git worktree` copies under a gitignored `tmp/arms/` directory when two versions must run side by side) so machine drift hits both equally.
- **Verify isolation:** run the unchanged command twice from a fresh reset and diff end states. Fix any state leak before timing.
- **Measure an A/A noise floor:** run unchanged code against itself across interleaved rounds (at least 4 runs per arm). If it reports a difference, fix leaks, quiet the machine, or add runs until it ties.
- **For memory, measure peak RSS:** use `/usr/bin/time -l` (macOS) or `/usr/bin/time -v` (Linux), never total bytes allocated. Allocation volume can drop while peak RSS stays flat.
- **Confirm config flags are read:** before tuning runner or tool config, verify the tool actually reads the key instead of ignoring it silently.

## Serverless and edge functions (Lambda, Cloudflare Workers, proxies)

- **Separate cold starts from warm invocations:** cold start is dominated by bundle download, parse, top-level module evaluation, and initial connections; warm execution is dominated by per-request work. Measure and optimize them separately.
- **Control external latency:** stub or pin upstream API calls in local/staging benchmarks so upstream jitter does not drown out your code changes, then confirm on a real deployment.
- **Watch tail latency:** report median and p95 (or cold-start distribution), not only mean, because occasional init spikes hide in averages.

## CI pipelines and E2E test suites

- **Profile the critical path:** map the timeline across parallel jobs and steps to find the longest serial chain from trigger to mergeable check. Shaving 2 minutes off a non-critical parallel job saves 0 seconds of wall time.
- **Separate queue wait from run time:** ignore runner provisioning wait when comparing job changes, unless runner selection itself is the change.
- **Compare matched runs:** compare runs on the same runner class and cache state (cold cache vs warm cache separately), across multiple runs to account for shared-runner jitter.
- **Check correctness guards:** make sure parallelizing, sharding, or caching tests does not skip coverage, hide flaky failures, or reuse stale build artifacts.
