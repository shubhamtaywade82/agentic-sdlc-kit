# ADR-0053: A browser-UI project carries no Node label; its Node server is declared by its pack

Status: proposed (2026-12-20)
Related ADRs: ADR-0023 §4 (technology neutrality), ADR-0045 (first-party stack packs), ADR-0049 (known-stack set), ADR-0052 (work intake: `pack.yields_to`, core names no technology)

## Context

The stack detector labels every TypeScript project `node-typescript` (`detectNodeStacks` in `packages/core/src/discovery/stack-detector.ts`). A React or Next.js app is a TypeScript project, so it carries `node-typescript` too. Routing reads that label as "a Node backend exists", so the Node skill pack is offered on a frontend. `kit work route` on `fixture-react-spa` returned `['react-typescript', 'node-typescript']`.

The same label causes a second fault. `proposeProfileForScan` tests `has('react')`, but the detector never emits `react`; it emits `react-typescript`. A React-only repository therefore fell through to `node-typescript-sdk`, a library profile.

The `pack.yields_to` workaround (`node-agent-skills` steps aside on `react-typescript` and `nextjs` unless `package.json` names a Node server framework) corrects the serving decision. The label still says Node, so every other consumer of the label is wrong.

Two root fixes were ruled out:

- **Naming server frameworks in the detector.** The detector would then know which technologies make a Node backend. ADR-0052 and the ratchet keep technology names out of core.
- **Detecting stacks through packs now** (ADR-0049, decision 1). The scanner is reached from 14 non-test files across core and the CLI, so pack evidence would have to be threaded through every onboarding, discovery and feature path. That is the ADR-0045 migration, not a label fix.

## Decision

1. **A browser-UI project is labelled with its UI stacks only.** A project that depends on `next` is labelled `nextjs`. A project that depends on `react` and uses TypeScript is labelled `react-typescript`. Neither carries `node-typescript` or `node`, whether or not it has a server.
2. **A TypeScript project with no browser UI is `node-typescript`**, as before. It is a library, CLI or service, and it runs on Node.
3. **A JavaScript project with a `package.json` and no browser UI is `node`**, as before. A JavaScript browser app carries no label.
4. **A Node backend on a browser-UI repository is declared by the pack that owns it.** The pack lists every UI stack it serves in `pack.stacks`, and it lists the same stacks in `pack.yields_to.stacks` with `unless` set to its server evidence. It steps aside on a frontend-only repository and keeps serving a fullstack one. Core names no server framework.
5. **The scaffoldable list is unchanged** (ADR-0049, decision 2). `node-typescript` and `react-typescript` stay scaffoldable. No stack id is added or removed.
6. **The profile proposal matches the React UI family by its id prefix** (`react`), so a React repository is proposed `nextjs-workbench`. The `nextjs-workbench` catalog entry no longer lists `node-typescript`.

## Options evaluated

- **(a) Label TypeScript without a server framework as `react-typescript` only.** Adopted in part. The label half is decision 1. The server half is decision 4, so the server check is pack data and core names no framework.
- **(b) Keep `node-typescript` for commands and stop it implying a backend.** Rejected. Packs declare `pack.stacks` by id, and routing matches the id. The id itself carries the backend meaning, so a second id would leave the label's meaning in place.
- **(c) Make the label evidence-based.** Deferred. Evidence-based detection is the target state (ADR-0049, decision 1), and it needs the migration described in Follow-up 2.

## Consequences

- **Fixtures.** `fixture-react-spa` is `['react-typescript']`; it was `['react-typescript', 'node-typescript']`. `fixture-node-fullstack` and `fixture-node-typescript` stay `['node']`. `fixture-node-typescript` is labelled `node` rather than `node-typescript` because it declares no `tsconfig.json` and no `typescript` dependency. This decision does not change that.
- **Parity oracle.** `tech-parity.golden.json` loses `node-typescript` from the stack lists of three records (`nextjs`, `react-typescript`, `rails-react`), in both scan and profile. Commands and every other field are unchanged. The golden was updated from a reviewed diff in this change, not by regeneration.
- **Ratchet.** `check:tech-neutrality` goes from 449 to 447 references: `stack-detector.ts` `node-typescript` 2 → 1 and `profiles.ts` `node-typescript` 9 → 8. The baseline only moved down.
- **Routing.** A React-only repository routes with `['react-typescript']` and no Node skills. A fullstack repository also routes with `['react-typescript']`; its Node skills are served only by a pack that declares the UI stacks (decision 4).
- **Profile proposal.** A React repository, React-only or fullstack, is proposed `nextjs-workbench`. It was `node-typescript-sdk`.
- **Known limitation.** The rule reads the dependency, not the runtime. A Node program that renders terminal output with React (an Ink-style CLI) is classified as a browser UI and loses its Node label. Such a repository is served only by a pack that declares its UI stacks and whose server evidence holds. The detector cannot tell the two apart without naming technologies, so the limitation stays until Follow-up 2.
- **External contract change.** `node-agent-skills` must add `react-typescript` and `nextjs` to `pack.stacks` to keep serving fullstack repositories. Until its manifest does, fullstack repositories lose its skills. This repository's route test declares that contract.

## `yields_to` review

Not removable yet. Its frontend effect is now carried by the label: a Node pack that lists only Node stacks is not offered on a frontend. What remains is the server exception. `unless` is the only place in the kit that records that a repository has a Node server, so removing `yields_to` would stop fullstack Node-skill serving. Removal waits on Follow-up 2.

## Follow-up (not part of this decision)

1. **`node-agent-skills`.** Add `react-typescript` and `nextjs` to `pack.stacks` and keep `yields_to`. This must ship before fullstack repositories rely on the kit's next release.
2. **Detection through packs** (ADR-0049, follow-up 1 and 2). Move the server evidence into the Node pack's `detection` and stop the core detector from labelling Node stacks. `yields_to.unless` can then be retired.
3. **Detection-only refusal** (ADR-0049, follow-up 3). Not part of this change.
