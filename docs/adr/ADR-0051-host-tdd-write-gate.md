# ADR-0051: Host TDD write gate: the Kit owns the transition table, hosts store the phase

Status: proposed (2026-12-15)
Related ADRs: ADR-ECO-003 (Kit / Agentic Mods boundary), ADR-0018 (TDD session persistence)

## Context

ADR-ECO-003 makes the Kit the authority for TDD transitions. The host write gate that agentic-mods `tdd-conductor` enforces (deny an Edit/Write to production code until a failing test has been observed) still lives only in agentic-mods, in `packages/core/src/tdd.ts`: `nextPhase`, `productionWriteAllowed` and `isTestPath`. agentic-mods PR #29 deletes those functions, but `tdd-conductor` on its `main` branch still calls all three, so deleting them first breaks the Mods build.

The Kit's workflow TDD machine (`TddSession` in `tdd/cycle.ts`) is not a drop-in replacement. Its `TddPhase` names the step a task is waiting for (`'red'` means "a failing test is still owed") and it records timestamps and evidence. The host gate's phase names the last step the host verified (`'red'` means "a failing test was observed, production code may now be written"), and it is a pure function a hook calls between test runs. Mapping one onto the other would change what an installed hook allows.

## Decision

1. **The Kit owns the host write gate.** `nextTddGatePhase`, `productionWriteAllowed` and `isTestPath` live in `packages/core/src/tdd/host-gate.ts`. The transition table is the one agentic-mods shipped, kept verbatim (including the reason strings a host shows), so moving the authority changes no behaviour inside the vocabulary.
2. **The vocabulary belongs to contracts.** `TDD_GATE_PHASES`, `TDD_GATE_EVENTS`, `TddGatePhase`, `TddGateEvent` and `TddGateTransition` are defined once in `packages/contracts/src/control-plane/tdd-gate-vocabulary.ts`, which has no runtime imports, and are published on `@agentic-sdlc-kit/contracts/tdd-gate` and the contracts root.
3. **Hosts bundle a lightweight entry.** `@agentic-sdlc-kit/core/tdd-gate` exports only the three functions and loads only the gate module and the contracts vocabulary subpath, like `@agentic-sdlc-kit/core/autonomy` (ADR on the light policy entry, PR #326). The same functions are exported from the core root; neither is a copy.
4. **The gate fails closed outside its vocabulary.** An unknown phase or event yields `{ ok: false }`, and `productionWriteAllowed` is false for an unknown phase. agentic-mods returned `undefined` for an unknown event and kept an unknown phase on rejected events; hosts already normalise a stored value to `'idle'` before calling the gate, so this tightens nothing a host can reach today.
5. **The names differ from the workflow machine's.** Gate types are prefixed `TddGate*` and the transition function is `nextTddGatePhase`, so the core root never exports two meanings of `TddPhase`.

## Migration (agentic-mods)

1. Kit: this change (contracts vocabulary, gate, light entry, tests). Released only with the owner's approval.
2. agentic-mods: the bridge package (`@agentic-mods/core`) re-exports the Kit gate; `tdd-conductor` switches to it. A differential test proves the Kit gate and the local functions agree on the whole domain. The local functions stay until that is proven on a released Kit.
3. agentic-mods #29 resumes and removes the local functions only after step 2 merges.

## Alternatives considered

- **Map the host gate onto `TddSession`.** Rejected. The phase meanings differ, and the session records evidence the hook does not have, so an installed hook's allow/deny decisions would change.
- **Keep the gate in agentic-mods.** Rejected. It contradicts ADR-ECO-003 and leaves the TDD discipline with two owners.
- **Export the functions only from the core root.** Rejected. The root pulls in zod and node built-ins; installed hooks bundle without `node_modules` and need the small entry.

## Consequences

- One authority for the TDD write gate; agentic-mods becomes integration only for TDD, as it already is for autonomy policy.
- The Kit's public surface grows by two subpaths (`contracts/tdd-gate`, `core/tdd-gate`), pinned by the exports-map tests.
- agentic-mods can only consume the gate from a released Kit; until then the Mods migration PR is proven against packed tarballs.
