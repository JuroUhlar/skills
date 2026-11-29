# Reverse-spec matrices and skeleton

Pick the closest archetype below and adjust its rows to fit the system. Keep the same rows and order across every unit in scope so missing or inconsistent handling stands out by comparison.

## Archetypes

### Client or server SDK / library

- **Unit and phases:** a method or client lifecycle (construct/configure, invalid-input immediate reject, in-flight request/work, resolve/reject, teardown/dispose).
- **Variant axis:** constructor options, per-call overrides, auth/keys, region/endpoint, runtime (browser, Node, edge/Workers), cache state.
- **Interrupts and failures:** `AbortSignal`/timeout, second concurrent call while one is in flight, network drop/DNS failure, upstream `429`/`5xx`, malformed or truncated response, expired credentials, page unload or process exit mid-call.
- **Cross-cutting order:** input validation, retries and backoff, caching and deduplication, error types and shapes, headers/telemetry, tree-shaking/side effects, TypeScript types vs runtime behavior.

### Proxy, edge worker, or HTTP API

- **Unit and phases:** a request (receive and match route, immediate reject/short-circuit, transform and forward upstream, stream response back, finish and log).
- **Variant axis:** HTTP method, path/query params, auth headers and cookies, content type, encoding/compression, config/env vars, cache hit vs miss.
- **Interrupts and failures:** client disconnects mid-request or mid-stream, upstream timeout, upstream `4xx`/`5xx` or bad redirect, malformed or oversized body, missing/hop-by-hop headers, invalid env/secret config, concurrent cache fill.
- **Cross-cutting order:** header and cookie stripping/forwarding, host and URL rewriting, CORS, caching headers, status code mapping, error body format, rate limits, logging/PII redaction.

### Command-line tool

- **Unit and phases:** an invocation (parse args/config, exit immediately on help/version/bad args, start and first side effect, while running, finish with output and exit code).
- **Variant axis:** flags, env vars, config files, TTY vs piped stdin/stdout, `--json`, `--dry-run`, verbosity.
- **Interrupts and failures:** `Ctrl+C` (`SIGINT`) once and twice, `SIGTERM`, terminal closed (`SIGHUP`), closed pipe (`SIGPIPE`), network loss, disk full or locked file, input changed mid-run, two concurrent runs, hard kill (`SIGKILL` leftovers on disk).
- **Cross-cutting order:** config precedence, output modes, exit codes, concurrency/locking, caching, proxy/network settings, permissions.

### Web UI or interactive app

- **Unit and phases:** a screen or interaction (arrive/start, leave without acting, enter active edit/gesture, while active, commit/finish).
- **Variant axis:** user role/plan, record state (empty, draft, locked, archived), feature flags, keyboard/pointer modifiers.
- **Interrupts and failures:** `Escape`/cancel, browser back/forward, reload, tab close, in-app navigation, network drop or timeout, session expiry, same item edited in another tab or by another user, focus loss, autofill.
- **Cross-cutting order:** permissions, validation and error display, unsaved-changes guard, undo/rollback, optimistic updates, offline behavior, URL state, accessibility, visible side effects (emails/webhooks).

## Unit skeleton

Use one consistent layout per feature, method, route, or command (drop headings only if unused across the entire scope):

```markdown
## <Unit name>

Commit: `<short-sha>` | Status: `code-only` or `verified`

### Normal flow
1. Start / receive
2. Immediate exit cases
3. Active / in-flight behavior
4. Finish / return value and visible side effects

### Variants
| Option / state | Effect before start | Effect while active |
| --- | --- | --- |

### Interrupts and failures
| Trigger | Observed behavior | Cleanup / leftovers |
| --- | --- | --- |

### Cross-cutting concerns
- <concern 1>: <observed behavior>

### Surprises and open questions
- [code-only | verified] <what looks wrong or inconsistent> (`path/to/file:line`)
```
