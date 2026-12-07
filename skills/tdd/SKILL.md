---
name: tdd
description: Use when writing, changing, or rewriting tests, building features or regression fixes test-first, or auditing test coverage and quality.
metadata:
  inspiration:
    - https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd
    - https://github.com/obra/superpowers/tree/main/skills/test-driven-development
    - https://github.com/cursor/plugins/tree/main/pstack/skills/principle-test-behavior-not-implementation
---

# Test-Driven Development

Write tests that protect real user and caller behavior, or audit an existing suite for gaps and weak tests. Consult every relevant section before you write code, not after.

Read `GLOSSARY.md` (if present) so your test names match the project's domain vocabulary, and respect recorded constraints in `ADRS.md` (or `docs/adr/` or `CONTRIBUTING.md` if present).

## Test checklist

Good tests share five properties:

- **Tested at public interfaces:** assert observable outcomes through the outermost practical interface (see [Interfaces: where tests go](#interfaces-where-tests-go)).
- **Concrete, independent expectations:** derive expected values from known-good literals or the spec (see [Anti-patterns](#anti-patterns)).
- **Fails on real regressions:** breaking a production branch, side effect, or validation fails at least one test (see [Before done: mutation check](#before-done-mutation-check)).
- **Minimal, faithful mocks:** mock only external boundaries and assert the real component's behavior (see [Mocking](#mocking)).
- **Worth maintaining:** every test guards a lasting user or caller contract (see [When a test isn't worth it](#when-a-test-isnt-worth-it)).

## Choose the mode

- **Building or fixing behavior:** agree on the interfaces first ([Interfaces: where tests go](#interfaces-where-tests-go)), then follow [The loop](#the-loop) one vertical slice at a time.
- **Auditing existing tests:** score the suite against the **Test checklist** and follow [Auditing existing tests](#auditing-existing-tests).

## Interfaces: where tests go

Test through the public **interface**, where callers observe behavior without reaching inside. Never test internals directly.

- **Agree on interfaces first:** before writing any test, list the public interfaces you plan to test and confirm them with the user. Interfaces in a spec the user already confirmed count as confirmed. Write one line per interface stating what it catches and what it misses, then ask: "Which public interfaces should we test?"
- **Prefer the outermost interface:** fewer, broader tests beat many narrow ones.
  - Default to end-to-end or route-level tests, one per user story or expected behavior in the spec.
  - Write unit tests only at a module boundary, or for logic with many input/output cases that are expensive to reach from outside (such as a filter, parser, or pricing rule).
  - Drop to a lower level when the outer one is slow or flaky to set up (see [When a test isn't worth it](#when-a-test-isnt-worth-it)).
  - BAD: a unit test for a thin route handler whose route an end-to-end test already covers.
  - GOOD: a table of inputs and outputs for the filter function that handler calls.

Make the change easy, then make the easy change: when coupling blocks clean testing, pin existing behavior with characterization tests or an executable baseline first, land the [pre-factor](../core-principles/SKILL.md#pre-factor) in its own commit, then add the new feature's tests and code.

## The loop

1. **Name the break:** before writing the test, state which production change should make it fail and confirm that change would be a real bug, not an intentional choice. If you cannot name one, redesign the test around an observable behavior.
2. **Red:** write one test for one behavior against real code and run it. For new behavior or a bug fix, confirm it fails (not errors on a typo or bad import) because the behavior is missing or shows the reported symptom; if it passes immediately, fix the test. When adding characterization tests for existing behavior, confirm the test passes, then use the [mutation check](#before-done-mutation-check) to verify it fails when that behavior breaks.
3. **Green:** write the minimum production code needed to make the test pass, with no speculative options or features.
   - Never edit a test to fit a wrong implementation, and never weaken an assertion unless the expected behavior genuinely changed.
   - If you wrote new production code before its test, delete it and restart from the test instead of keeping it "as reference". Throwaway exploration is fine as long as you discard it.
4. **Refactor:** once the test is green, clean up any duplication, naming, or shape issues this cycle introduced without adding behavior. Keep tests green after each change, and skip this step if nothing needs cleanup.
5. **Check:** run the targeted test, then run the project's full test suite before calling the work done. Report every failure by name, including ones you did not cause.
6. **Repeat in vertical slices:** build one interface, one test, and one implementation at a time so each cycle informs the next.

## When a test isn't worth it

Do not force an automated test when the path is unclear or costs too much to maintain, such as:
- heavy setup or brittle mocks
- production-only state
- slow end-to-end flows with an unclear reproduction

Prefer no new test over a bad one (one that mostly tests mocks, encodes implementation details, depends on fragile timing, or would be deleted right after proving a fix). Use the closest executable check instead (a script, reproduction command, or browser check) per [`verify-with-proof`](../verify-with-proof/SKILL.md), and note why in your report.

## Anti-patterns

- **Implementation-coupled:** mocks internal collaborators, tests private methods, or checks a side channel (such as querying the database directly instead of reading through the public interface). Tell: the test breaks during a refactor with no behavior change.
- **Tautological:** recomputes the expected value the same way the production code does (`expect(add(a, b)).toBe(a + b)`).
- **Vacuous:** would still pass if every imported function returned `undefined`. Watch for loose assertions (`toBeDefined`, `toBeTruthy`, `not.toThrow`, `toBeGreaterThan(0)`), call-only checks (`toHaveBeenCalled`), or assertions on data the test built itself. Assert a literal output or effect for a concrete input, and when asserting an absence, also assert presence on another input.
- **Change detector:** fails only on an intentional choice (a constant's value, exact message wording, or private structure). Instead of checking `MAX_RETRIES === 5`, verify that a failing call retries 5 times and does not make a 6th attempt.
- **Testing the framework:** tests upstream framework behavior instead of the contract your code makes at its boundary.
- **Conversation-fitted:** proves only the current prompt rather than a lasting contract. Tell: the test name restates the task, bug, or review comment instead of behavior callers rely on.

## Mocking

Mock only at external system boundaries (external APIs, time or randomness, and databases or filesystems only when a test database or temp directory is impractical), never internal collaborators.

- **Assert the contract, not the mock:** assert the real component's observable behavior, not a stub's hardcoded return value or an internal helper call. Asserting outbound boundary calls (contract-critical arguments and call order) is fine when that call is the component's observable effect.
- **Mock at the right level:** learn every side effect of the real method first, mock the slow or external call below it, and keep the logic you care about real.
- **Keep mocks faithful:** assert contract-critical arguments and call order, give each branch (success, error, malformed) its own fixture, and mirror the complete real structure rather than only the fields your test reads.
- **Keep test helpers out of production classes:** when mock setup grows larger than the test logic, switch to an integration test with real components.

## Before done: mutation check

Reading tests alone makes it easy to overestimate what they catch. Check whether realistic breaks in the code you touched would actually fail the suite:
- change a constant or argument
- flip or drop a branch
- remove a side effect
- return an empty or default value
- skip validation for zero, empty, or malformed input

For any critical behavior where you are unsure a test would catch the break, temporarily introduce that break, run the targeted test to verify it fails, and revert the break.

## Auditing existing tests

Line coverage shows what ran, not what is protected. Judge existing tests by what regressions they actually catch:

1. Scan the target tests against the **Test checklist** and [Anti-patterns](#anti-patterns), and list tests to rewrite or delete.
2. Use real mutation testing to find unprotected behavior:
   - Offer to run the ecosystem's mutation testing tool (such as Stryker, `mutmut`, or `cargo-mutants`) scoped to the audited files. Always ask first because mutation runs can be slow.
   - When no mutation tool is available or a full run is too slow, spot-check the highest-risk paths by temporarily introducing a realistic break, running the tests to see if they fail, and reverting.
   - Killed mutants prove the tests catch regressions. A surviving mutant proves unprotected behavior only when it changes observable behavior; report equivalent mutants (mutations that preserve behavior) separately instead of recommending tests for them.
3. Report per feature what is protected, what is unprotected (with the surviving mutation), and which tests to fix or delete. Do not write new tests unless asked.

## When stuck

- If code is hard to test or forces you to mock everything, the design is too coupled. Simplify the interface and inject dependencies.
- If test setup is huge, extract shared helpers. If setup is still huge, simplify the design.

## Report

Report evidence, not just outcomes: the failing-before test and its error, the passing-after run, and the full-suite status. If there was no failing-before test, explain why and name the closest executable check you ran.

## Next

Offer to prove the behavior on the running build with [`verify-with-proof`](../verify-with-proof/SKILL.md).
