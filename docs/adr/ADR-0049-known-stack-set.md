# ADR-0049: Known-stack set: scaffoldable stacks are an explicit list; packs own detection and commands

Status: accepted (2026-12-14)
Related ADRs: ADR-0045 (first-party stack packs)

## Context

Two sources currently decide which stack ids exist, and they disagree.

- The static registry in `packages/core/src/stacks/stack-pack.ts` defines six stacks: `node-typescript`, `react-typescript`, `ruby-rails`, `ruby`, `python` and `go`. `kit new`, `kit skills`, `kit install` and `skills-pack.ts` all gate on `resolveStackPack`, so these six are the ids they accept.
- The first-party packs define nine stacks. The three beyond the six are detection-only. `nextjs` and `node` declare only a `node --test` override, and `rust` declares no commands.

Gating scaffolding on "the pack declares commands" does not separate the two groups. `nextjs` and `node` declare commands, but only as overrides that apply to a `node --test` project. `rust` declares none.

## Decision

1. **Detection and commands belong to packs.** A stack is present in a repository when its pack's detection holds. Its commands come from that pack.
2. **Scaffoldability belongs to one explicit list.** The list is owned by the skills and scaffolding module and holds exactly six ids: `node-typescript`, `react-typescript`, `ruby-rails`, `ruby`, `python`, `go`. Those are the ids `kit new`, `kit skills` and `kit install` accept.
3. **A detected stack outside the list is valid, but not scaffoldable.** `nextjs`, `node`, `rust` and any future pack stack can be detected and profiled. `kit new`, `kit skills` and `kit install` refuse them with an error that names the stack as detection-only, not one that calls it unknown.
4. **Adding a pack does not make a stack scaffoldable.** Changing the list takes an ADR.
5. **Aliases keep working.** `react-spa` and `rails-hotwire` resolve to the scaffoldable stacks they name.
6. **User-visible behaviour is unchanged by this decision.** The same six ids are accepted, and the `kit skills` help text lists the same six.

## Alternatives considered

- **Nine known stacks, packs as the authority.** Rejected. `kit new` would accept `nextjs`, `node` and `rust`, and their profiles would have no commands or only the `node --test` override. Verification would then pass without running anything for those projects, which the kit does not allow.
- **Derive the list from "the pack declares commands".** Rejected. It admits `nextjs` and `node`, whose only commands are a test-runner override, and excludes nothing that matters.
- **Keep the static registry as the authority.** Rejected. It duplicates pack detection, and it is the legacy structure the migration removes. The decision keeps the list and moves it out of the registry.

## Consequences

- The static registry loses its role as the gate. What remains of it is the list, which moves to the skills and scaffolding module.
- The three detection-only stacks get a clear refusal instead of "unknown stack".
- Deleting `stack-pack.ts` and `stack-commands.ts` waits until their call sites move to the list and to the packs. That is a separate change.

## Follow-up (not part of this decision's change)

1. Move the six-id list into the skills and scaffolding module as a named constant. Replace the `resolveStackPack` gate in `app-workflow.ts`, `skills-pack.ts`, `commands/skills.ts` and `commands/install.ts`.
2. Delete `stack-pack.ts` and `stack-commands.ts` once nothing imports them. Scaffolding commands then come from the packs.
3. Add the detection-only refusal, with a test for each of `nextjs`, `node` and `rust`.
