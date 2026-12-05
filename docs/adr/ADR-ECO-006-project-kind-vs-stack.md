# ADR-ECO-006: Project kind is separate from technology stack

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

The `ProjectProfile` contract models a project by `stack` (node-typescript, ruby-rails, react, ...) plus `commands`. Two consumers as different as a published TypeScript SDK and a Next.js workbench share the same stack yet need different verification and release contracts: tarball install smoke tests and npm release gates versus build/typecheck/component tests and deployment. Modelling them as one dimension forces wrong defaults on both.

## Decision

The project profile models **independent dimensions** (additive to schema version 1, so existing profiles stay valid):

- **Project kind** (`kind`, optional on `ProjectProfile`): `application`, `service`, `library`, `ruby-gem`, `agent-runtime`, `trading-bot`, `workbench`, `infrastructure`, `monorepo`, `generic`. A profile without `kind` keeps its exact pre-existing behaviour.
- **Stack** (`stack`, unchanged): Ruby/Rails, Node/TypeScript, React/TypeScript, Next.js, Python, Go, Rust, Java, .NET, mixed.
- **Verification contract** (`commands`, unchanged): test, lint, typecheck, build argument arrays.
- **Release contract** (`release.channel`, optional): `npm`, `rubygems`, `github-release`, `marketplace`, `internal`, `none`.

A curated profile catalog (`packages/core/src/project-profile/profiles.ts`) defines the initial profiles from the plan §D2 — `node-typescript-sdk`, `ruby-gem`, `rails-app`, `rails-api`, `nextjs-workbench`, `trading-app-node`, `trading-app-ruby`, `agent-runtime-ts`, `agent-runtime-ruby`, `monorepo`, `generic` — each pairing a kind with the stacks, verification and release concerns.

## Rules

- A TypeScript SDK and a Next.js workbench sharing TypeScript are distinguished by kind, not by inventing a new stack entry.
- A profile is only *supported* once a fixture or real consumer repository passes onboarding and verification with it; until then it is proposed, not promised.
- `kit inspect` stays read-only; `kit init` proposes a profile from evidence and never renames branches, replaces scripts or changes the package manager (existing conventions win).
- Existing repository conventions win by default (plan D3).

## Consequences

- Profile-aware verification and release gates can differ correctly between SDKs, gems, workbenches, trading apps and runtimes.
- The profile schema stays additive: no migration is required for existing `.ai-kit/project.yml` files.
- Greenfield scaffolding (`kit new`) can target the same catalog so new and existing projects converge on equivalent contracts (plan D6/KIT-005).
