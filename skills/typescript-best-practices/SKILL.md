---
name: typescript-best-practices
description: Use when designing TypeScript types, schemas, parsers, or type guards, or reviewing TypeScript type safety.
metadata:
  inspiration:
    - https://github.com/cursor/plugins/tree/main/pstack/skills/typescript-best-practices
---

# TypeScript best practices

TypeScript specifics for [Make wrong state unrepresentable](../core-principles/SKILL.md#make-wrong-state-unrepresentable) and [Parse, don't validate](../core-principles/SKILL.md#parse-dont-validate).

## Modeling state in TypeScript

- Discriminated unions over bags of optional fields (`{ kind: "open" } | { kind: "done"; at: Date }`, not `{ done: boolean; doneAt?: Date }`).
- String or number literal unions over plain `string`/`number`, and branded primitives (`type UserId = string & { readonly __brand: "UserId" }`) so swapped IDs fail to compile. Create brands only in a verifying guard or parser, never via `as UserId`.
- Exhaustive switches end with `default: { const _exhaustive: never = s; return _exhaustive }` (or `void _exhaustive` in a statement switch).
- Derive types from the source-of-truth schema (`z.infer<typeof UserSchema>`, generated OpenAPI/DB types) instead of writing a duplicate interface.
- Never use `as`, `any`, `@ts-ignore`, or non-null `!` to quiet the compiler; prove the fact or fix the type.

## Parse at the edge and narrow

- External data (`JSON.parse`, `fetch`, `postMessage`, env, files, DB rows) is `unknown`, never `any`. Parse into domain types once at the edge; past the parser, use domain types and do not leak wire or storage shapes (exceptions for `unknown`: type guard input, error `cause`, generic constraint).
- Narrow in order: discriminant `switch`/`if` > `in` > `typeof`/`instanceof` > type guard > `as` after validation.
- A type guard must verify every field `x is T` claims; a lying guard hides bugs behind a safe-looking name.

## Schemas before hand-written guards

- Use the repo's runtime schema library (zod, valibot, etc.) and infer the type. When the type comes first, annotate the schema (`const UserSchema: z.ZodType<User> = ...`) so dropped required fields fail to compile; verify optional fields separately (for example with a test or explicit key check), because TypeScript allows a schema that omits optional keys.
- Use `safeParse` when failure is an expected branch, `parse` when failure is a bug. Do not add a schema dependency for a single guard.

## Constructing types and small tools

- Encode invariants (rules that must always hold) in the shape: non-empty `[T, ...T[]]`, paired items `[T, T][]`, range `{ start: Date; durationMs: number }` (derive `end`).
- Use `satisfies` over `as` or broad annotations so known keys stay narrow (`const handlers = { start, stop } satisfies Record<string, Handler>` catches `handlers.strat`). Never `as unknown as T`.
- Derive shapes with `Pick`, `Omit`, `Parameters`, `ReturnType`, `Awaited`, and `typeof` instead of hand-copying interfaces.
- Use object arguments when a function takes 2+ parameters so swapped arguments fail to compile; skip on hot paths where allocation matters.
