# ADR-0046: NEMESIS control-plane conformance (v1.0.0)

Status: accepted (2026-12-12)
Related specs: `docs/architecture/NEMESIS_SPEC.md` (v1.0.0, sha256 `a6fbf11e7dfe681a11b9559a8418144eae34e52be510541c7cc65893bc665595`)
Related ADRs: ADR-0018, ADR-0024, ADR-ECO-003
Amended by: ADR-0050 (spec v1.1.0, POL-06 gates commit, push and pull requests) and ADR-0061 (spec v1.2.0, standing approval; the current digest is in `docs/architecture/NEMESIS_SPEC.sha256`)
Related tasks: NEMESIS T1.1, T1.4, T1.5

## Context

NEMESIS v1.0.0 defines the policy-governed, evidence-driven control plane
for the ecosystem. The kit owns portable lifecycle, policy, and evidence
logic; the mods own the Claude Code marketplace; ci-agent owns independent
CI validation.

Three parts of the specification do not match the kit's incumbent design:

1. §13.3 names SQLite for mutable workflow state; the kit persists
   workflow state as atomically written JSON with hash-chained records
   (ADR-0018, ADR-0024).
2. §6.1 defines 13 workflow states + 3 terminal exits; the application
   workflow has 10 stages and 5 statuses.
3. §3.2 says mods "MAY import the kit"; ADR-ECO-003 permits only the
   bridge package in `agentic-mods` to coordinate kit APIs.

This ADR records the conformance decisions so the same question is not
reopened in every phase. Normative behaviour in the spec is unchanged:
gates fail closed, evidence is bound to the diff it judged, and state
transitions are checkpointed.

## Decision

### 1. One canonical specification, pinned by the other repositories

`agentic-sdlc-kit/docs/architecture/NEMESIS_SPEC.md` is the single
authority. Other repositories carry a pointer with the spec version, the
kit commit, and the SHA-256 digest; they do not carry divergent copies.

### 2. The JSON store satisfies §13.3 now; SQLite is deferred behind a port

The existing store is the authoritative implementation for Phase 1:

- writes are atomic (temporary file + rename), so a reader sees the old
  or the new state, never a partial one;
- step records are hash-chained, so tampering or truncation is detected
  rather than silently reset;
- every transition writes a checkpoint before the next step executes
  (T1.5), and a failed chain verification enters controlled recovery
  instead of overwriting state;
- evidence carries `head_sha` and the canonical diff fingerprint (T1.4),
  so stale evidence cannot satisfy G-VERIFY.

A SQLite adapter is deferred, not rejected. It will be introduced behind
a storage port in a separate package when multi-writer concurrency or
state volume requires it; `packages/core` stays runtime-independent and
does not import `node:sqlite`. Until then, "SQLite" in the spec is read as
"a durable, transactional local store"; the JSON store meets that
contract for the kit's single-writer lifecycle.

### 3. Application stages map onto NEMESIS states; gates attach to transitions

Phase 1 keeps the 10 application stages and adds fail-closed gates at the
transitions that map to NEMESIS states. T2.2 introduces the full `ST-*`
table.

| Application stage | NEMESIS state | Gate required to leave the stage |
|---|---|---|
| `intake` | ST-01 INTAKE | G-INTAKE |
| `discovery` | ST-02 DISCOVERY | G-DISCOVERY |
| `requirements` | ST-03 SPECIFICATION | G-SPEC |
| `architecture` | ST-03 SPECIFICATION | G-SPEC |
| `planning` | ST-04 PLANNING → ST-05 APPROVAL | G-PLAN + G-APPROVAL |
| `scaffolding` | ST-06 EXECUTION (entry) | — (internal to EXECUTION) |
| `implementation` | ST-06 EXECUTION | G-EXEC |
| `verification` | ST-07 VERIFICATION | G-VERIFY |
| `review` | ST-08 REVIEW → ST-09 INTEGRATION | G-REVIEW + G-INTEGRATION |
| `release` | ST-10 RELEASE_READINESS | G-RELEASE |
| `completed` | ST-11 RELEASED | — |

`start` requires G-PREFLIGHT; `revise` requires G-SPEC; `resume` requires
the gate(s) that blocked the transition. `block` and `fail` are failure
paths, not forward advances, and stay ungated. ST-12 RETROSPECTIVE, ST-B,
ST-F, and ST-C are represented by the existing `blocked`/`failed`
statuses and retrospective reporting until T2.2.

A missing or invalid gate, or a stage whose context does not satisfy its
requirements, moves the run to `blocked` without advancing the stage. The
same gate is re-evaluated on resume.

### 4. ADR-ECO-003 remains the kit/mods boundary

"Mods MAY import the kit" means public package contracts and the bridge
package only. Individual mods must not import kit internals; the bridge
remains the only coordinator of kit APIs.

## Consequences

- The spec lands in one place and every other repository can pin it.
- Phase 1 can enforce fail-closed gates and evidence freshness without a
  storage migration or a state-model rewrite.
- The kit's runtime independence and the mods' independent policy logic
  are preserved.
- Deferring SQLite is a recorded, bounded deviation with an explicit
  trigger (multi-writer concurrency or state volume), not an implicit one.
