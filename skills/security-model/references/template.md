# SECURITY_MODEL.md template

Include only sections that help a reviewer decide what is and is not a reportable finding. Drop empty sections.

```markdown
# Security Model

Last reviewed: <YYYY-MM-DD, or "draft" until an owner approves> | Applies to: this directory and below

## System and Scope

<Purpose, deployment model (SaaS, self-hosted, SDK, proxy/edge worker, CLI), confirmed exposure, covered paths, and paths not covered.>

## Threat Model and Trust Boundaries

- **Assets:** <data, credentials, or operations that must be protected>
- **Actors and trust levels:** <specific actor classes and what each is trusted to do>
- **Attacker-controlled inputs:** <exact entry points, headers, parameters, and payloads>
- **Trust boundaries and assumptions:** <what upstream infrastructure or callers enforce>

## Component Map

Group by input trust level (for example "Untrusted external input" vs "Internal authenticated callers"). Mark a group `Unresolved` if trust level is not yet confirmed.

| Path | Purpose | Invariants |
| --- | --- | --- |
| `path/to/component/` | One-line security role | INV-1, INV-2 |

## Security Invariants

- **INV-1:** <property that must hold>. Enforced by: `symbolOrPath` (or `unknown`). Monitored by: `loggingOrAlertPath` (omit if none).
- **INV-2:** <property that must hold>. Enforced by: `symbolOrPath`.

Retired: <INV-n, reason> (omit until an ID is retired; never reuse retired IDs)

## Finding Classes

| Class | Invariant | Reportable | Severity context |
| --- | --- | --- | --- |
| Cross-tenant data read | INV-1 | Yes | Critical if unauthenticated; High if authenticated |
| Self-XSS | None | No | User can only affect their own session |
| <Class awaiting owner call> | None | Unresolved | Default reviewer severity applies |

## Out of Scope, Exclusions, and Accepted Risk

- Excluded: <specific finding class> in `path/to/scope` because <reason>.
- Accepted risk: <specific finding class> in `path/to/scope` because <reason>. Review by: <YYYY-MM-DD>.

## Known Limitations and Compensating Controls

<Owner-confirmed gaps and compensating controls a reviewer should weigh. Never record unfixed exploitable gaps in a public repo.>

## Overrides of Parent Policy

(Child policies only)
- Overrides `<parent>/SECURITY_MODEL.md` INV-n: <what changes here and why>.
```
