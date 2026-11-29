---
name: exp-fuzz
description: Use when the user invokes exp-fuzz to hunt bugs with property-based, differential, or stateful fuzz testing.
disable-model-invocation: true
metadata:
  inspiration:
    - https://github.com/trailofbits/skills/tree/main/plugins/property-based-testing/skills/property-based-testing
    - https://github.com/mmaaz-git/agentic-pbt
---

# Fuzz and property-based testing

Hunt bugs across whole input domains and action sequences instead of hand-picked examples. Works best on parsers, codecs, URL/header/cookie rewriters, schema validators, state machines, and refactors with a reference implementation.

## Rules

- **Stop early if there is no real oracle (an independent way to check correctness).** If the only check you can write is "does not throw" and untrusted-input crash safety is not the goal, say so and use example tests via [`tdd`](../tdd/SKILL.md) instead. First check whether a real property is buried under I/O and can be tested through a pure core.
- **Derive properties from the contract before reading the implementation.** Read docs, types, schemas, and callers first so you test claimed behavior rather than confirming how the code happens to work.
- **Test only claimed behavior.** Do not invent stricter rules than the contract or callers rely on.
- **Ask before adding a repo dependency.** Use an already-installed library or a throwaway script during bug hunting; ask the user before adding a new fuzzing package to the project manifest.
- **Keep product code read-only** during a bug-hunt pass unless the user asked to fix findings.

## Choose the mode

- **Property-based testing (default):** assert rules across generated structured inputs (`fast-check` in JS/TS, `hypothesis` in Python, `rapid` or `testing.F` in Go, `proptest` in Rust).
- **Differential fuzzing:** compare two implementations on the same inputs (old vs refactored code, fast path vs simple reference, client vs server codec).
- **Stateful fuzzing:** run generated sequences of operations against a simple reference model (caches, retries, queues, session state).
- **Coverage-guided fuzzing:** use for untrusted raw bytes or crash/DoS hunting (Go `testing.F`, `cargo-fuzz`, Jazzer, Atheris).

## Workflow

### 1. Pick the strongest property

Prefer stronger properties over weaker ones:

`no crash < type or shape preserved < invariant (a rule that must always hold) < idempotence (running twice matches running once) < roundtrip or differential oracle`

Common high-payoff properties:

- **Roundtrip / inverse:** `decode(encode(x)) == x`, `parse(format(x)) == x`.
- **Differential oracle:** `newImpl(x) == referenceImpl(x)`.
- **Idempotence:** `normalize(normalize(x)) == normalize(x)`.
- **Metamorphic rule** (changing an input in a known way changes output predictably): filtering a list never grows it; reversing input preserves the multiset of sorted output.
- **State-machine model:** after any sequence of valid actions, observable state matches a small in-memory model.

### 2. Build domain-shaped generators

- Construct valid structured inputs directly instead of generating random strings and discarding most cases with filters or `assume()`.
- Favor **sound** generators (every generated input obeys real caller preconditions) over exhaustive ones so failures are real bugs rather than invalid-input noise.
- Include targeted edge biases where bugs cluster: empty values, single elements, boundary lengths, Unicode and escaping, duplicate keys, case differences, and missing optional fields.

### 3. Run and audit passes too

A passing fuzz run can still test nothing. Always verify:

- **Execution health:** check how many cases actually ran and how many were skipped or filtered out. High discard rates mean the generator is fighting its constraints.
- **No tautologies:** never recompute the expected output with the same logic the production code uses.
- **Mutation check:** temporarily plant one realistic break in the target (drop a guard, flip a condition, skip escaping), confirm the property fails, and revert (see [`tdd#before-done-mutation-check`](../tdd/SKILL.md#before-done-mutation-check)).

### 4. Triage every failure

1. **Shrink and pin:** reduce the failure to the smallest counterexample and record the seed so it reproduces deterministically.
2. **Check preconditions:** trace real callers and external boundaries. If no real caller can pass that input, tighten the generator and re-run instead of reporting a false alarm.
3. **Classify real bugs:** `logic` (wrong result), `crash` (unhandled error on valid input), or `contract` (violates docs, types, or schema).

### 5. Lock regressions and decide what to keep

- Convert every confirmed minimal counterexample into a normal deterministic unit test.
- Keep the property or fuzz test in the suite only when the boundary is high-risk and the test is fast and bounded in CI; otherwise keep only the deterministic regression tests and remove the throwaway harness.

## Report

- **Setup:** target scope, mode, tool, case count, discard count, and which planted mutation the property caught.
- **Confirmed bugs:** minimal failing input, seed, contract violated, `file:line`, and classification (`logic`, `crash`, or `contract`).
- **False alarms filtered out:** generator preconditions tightened during triage.
- **Next step:** recommend keeping only deterministic regression tests or keeping a bounded property test in CI, and wait before editing product code.
