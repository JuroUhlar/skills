---
name: core-principles
description: Use when answering design or architecture trade-off questions ("should X live in A or B?"), weighing two options, planning or reviewing system architecture, judging a diff's size or structure, or when asked to apply core engineering principles.
metadata:
  inspiration:
    - https://github.com/cursor/plugins/blob/main/pstack/docs/guide/08-principles.md
    - https://github.com/cursor/plugins/tree/main/pstack/skills/architect
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/codebase-design
---

# Core principles

When a principle affects your decision, call it out: "Deep modules: merged three wrappers into `Cart.checkout`."

## Before you build

### Experience first

The user is whoever consumes the work: the end user, the colleague importing your API, or the next maintainer. Their experience beats implementation convenience.
- Write the caller's code first (README snippet or 2 to 3 real call sites), then fit the types to it.
- Where the spec is silent, what a reasonable user expects is the requirement.

### Call out wrong assumptions

If a request or goal rests on a wrong assumption (even implied), stop and say so before building. Propose the alternative and wait; building it anyway with a caveat does not count.

### Simplify by constraint or removal

Before adding machinery to handle a hard case, ask whether adding a constraint or dropping a feature eliminates the problem. Treat stated requirements as negotiable when a small constraint deletes most of the complexity.

### Ceremony matches scope

Skip specs, new abstractions, and multi-step plans for small localized fixes; do not skip design or verification for cross-cutting or hard-to-reverse changes.

### Be lazy

- Smallest diff that solves the problem; prefer deletion. Improvements outside the task go in a separate PR or a note.
- Search for existing code by domain concept, not request wording; check open PRs and settings first.
- Fix only failures you can reproduce without faking; report hypotheses instead of fixing them unasked.
- Before adding a guard, check, or helper, find a precedent in the repo; none means justify it or leave it out.
- Fix or remove a broken tool or step where the mistake happens instead of adding a workaround after it.
- Before deleting code that looks wrong, check git and PR history for why it exists.

### Pre-factor

Make the change easy, then make the easy change: land the behavior-preserving refactor in its own commit (or PR when large) before the feature diff.

### Redesign from first principles

Integrate a new requirement as if it existed from day one: redesign what it touches, not the whole codebase.
- Signs you bolted it on: an `if`/`else` chain grows a branch, two booleans must stay in sync, a flag threads through layers, the same workaround appears in unrelated places, or casts are needed to compile.

### Design it twice

For a new interface or architecture with no precedent: sketch 2 to 3 radically different designs (for example smallest interface, most flexible, easiest common case), pick one base, and fold in the best ideas. Never average them into a hybrid. For public APIs, irreversible choices, or real trade-offs, present the options and your pick before building; for reversible internals, proceed with your pick. Skip for established patterns.

## Shape of the code

### Deep modules

Lots of behavior behind a small interface.
- Minimize layers of indirection and abstraction: inline wrappers with one caller and layers that repeat the layer below; flatten any path that forces repeated Go-to-definition jumps.
- Hide transport, storage, and library details in names, types, and errors.
- Deletion test: delete the module in your head. If complexity vanishes, inline it; if it reappears across callers, keep it.
- Shrink state scope: return over mutate; locals over fields over module state over globals; derive instead of sync.
- Do not extract an interface with one implementation; add it when a second implementation (like a test fake) exists.
- Test through the interface (see [Interfaces: where tests go](../tdd/SKILL.md#interfaces-where-tests-go)).

### Locally right is globally right

The next contributor reads only the files they opened, copies the nearest example, and takes the shortest path that compiles. Make that path right: one owner per piece of state, one supported way to do each thing, build failures on internal imports, no hand-synced lists, and delete deprecated patterns so nobody copies them.

### Model the domain

- State machine over booleans and phase flags; lookup table or sum type over branches spread across files.
- Organize modules by domain knowledge (`pricing`, `invoices`), not pipeline steps (`load`, `validate`, `transform`, `save`) that repeat the same rules.
- Three similar lines beat an abstraction that removes no branches, duplicated rules, or invalid states.

### Make wrong state unrepresentable

Model valid states in the type system so illegal combinations fail to compile rather than failing at runtime.
- Use disjunctive (sum) types instead of one record with optional fields whose valid combinations only a comment explains.
- Use narrow enums or literal unions instead of plain strings or numbers, and distinct nominal/branded types for values that share a primitive (like `UserId` vs `OrderId`).
- Handle every variant exhaustively so adding a new case fails to compile wherever it is unhandled.
- Derive types from the source-of-truth schema (OpenAPI, DB migrations, runtime schema) instead of maintaining a hand-written copy.
- Prove invariants (rules that must always hold) to the type checker or fix the model instead of bypassing it with unsafe casts, escape hatches, or compiler suppressions.
- Stopping rule: strengthen a type only where a loose type forces a runtime check or throw (like `first(items)` requiring a non-empty list). Stop once callers handle the looser shape naturally (`sum([]) === 0`).

For TypeScript specifics, see [`typescript-best-practices`](../typescript-best-practices/SKILL.md).

### Parse, don't validate

Parse untrusted input into domain types once at the edge (CLI, config, env, network, APIs, DB, files) and trust the types inside; do not leak wire or storage types. Exception: destructive operations get their own guard at the call, where an empty value becomes a dangerous default (empty path = cwd).

## Failure modes and boundaries

### Precise signals

- Keep error fallbacks narrow; a "tool not installed" fallback catching every failure hides real errors.
- Absent is not empty: require explicit "none" where omission means default or auto-discover.
- Detect state, not platform: check the capability you depend on, not env vars that guess the environment, and rule out look-alikes.

### Fail closed

Default to rejecting loudly instead of guessing. Missing config, unknown enum values, auth checks, and partial parses should fail rather than silently falling back to empty, default, or allowed.

### Bound external work

Every call to a network, queue, filesystem, or paginated API needs an explicit timeout, retry cap, concurrency limit, and size bound. Avoid unbounded `while (hasMore)` loops and uncapped `Promise.all` fan-outs.

### Idempotent and separate

- For every state-changing command, job, or migration: assume it runs twice or crashed mid-run. Reconcile leftovers, and namespace artifacts by owner instead of relying on end-of-run cleanup.
- For concurrent writers: remove sharing first (each actor owns its target; merge on read). Lock only when one shared target is a real invariant; conventions are not concurrency control.

## Changing existing code

### Own broken glass you hit

Never shrug off a failing test, broken build, or blocking bug as "pre-existing" and walk away. Diagnose it, fix it if trivial or blocking, otherwise report the root cause and ask whether to fix it here or in a separate PR. Ownership means not leaving broken glass, not refactoring unrelated code.

### Breakage lives where grep stops

- Before a risky change, find the one fact that makes it safe and prove it instead of listing maybes.
- Look past symbol search: API JSON, DB columns, wire formats, other languages reading the same bytes, feature flags, teardown and async timing, pinned library versions.
- After a clean rebase, sweep trunk for new callers of what you moved or deleted.

### Judge reversibility by side effects

Reversibility depends on side effects, not `git revert`. A revert does not unsend emails; a flagged rollout stops being reversible once data is written in the new format.

### Parity keeps the bugs

In a behavior-preserving refactor or port, old behavior is the spec, bugs included. Note bugs and fix them after the structural change lands.

### Migrate callers, then delete

Migrate every caller and delete the old internal API (and tests that only protected it) in the same change. No "for now" compatibility layer unless external consumers depend on it. For published libraries or SDKs, check whether a backward-compatible deprecation avoids a major bump before proposing a breaking public API change. In a planned multi-step migration, declare upfront where breakage is allowed and converge on the target instead of adding throwaway shims.

## Performance and numbers

### Explain the number

Before reporting a speedup, regression, or eval result: name the profiled limiter ("why not twice as good?"), rule out measurement artifacts (errors, cached/skipped work, untuned baseline, noise), report run count and spread, and never compare ratios across scenarios doing different work.

### Cheapest fix first

For performance, try in order and stop at the first that meets the target: don't do it, don't do it again, do less, do it later, do it when idle, do it concurrently, do it cheaper.

Related: proof of done in [`verify-with-proof`](../verify-with-proof/SKILL.md), tests in [`tdd`](../tdd/SKILL.md), root causes in [`diagnose-bug`](../diagnose-bug/SKILL.md).
