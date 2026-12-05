# Quickstart: create a new project

Greenfield scaffolding by project kind. `kit new` generates the same profile schema and CI/release contracts that `kit init` would recommend for a comparable existing project (plan D6/KIT-005): a scaffolded SDK and an adopted SDK end up with equivalent `.ai-kit/project.yml` contracts.

## Steps

```bash
# 1. Scaffold by kind (node-typescript-sdk, ruby-gem, nextjs-workbench,
#    trading-app-node, agent-runtime-ts, ...)
kit new <name> --profile node-typescript-sdk

# 2. Inspect what was generated (read-only sanity check)
cd <name> && kit inspect .

# 3. Validate
kit doctor
kit verify
```

## Profile catalog

The curated catalog lives in `packages/core/src/project-profile/profiles.ts`. Initial profiles: `node-typescript-sdk`, `ruby-gem`, `rails-app`, `rails-api`, `nextjs-workbench`, `trading-app-node`, `trading-app-ruby`, `agent-runtime-ts`, `agent-runtime-ruby`, `monorepo`, `generic`.

A profile is only marked `supported` once a real fixture or consumer repository passes onboarding and verification with it (plan D2). Until then it is `proposed` and `kit new` treats it as a template to confirm, not a promise.

## Then

- Install host integration/skills as in the adopt guide.
- Add CI: reusable workflows pinned by SHA, and the CI Agent Action if advisory review is wanted.
- For publishable packages: npm-release-kit for npm; the Ruby release contract for gems.

## Rollback

A greenfield project is a directory; delete it. Nothing global was touched.

## Status

- **Proposed:** profile-driven `kit new --profile <id>` alignment (KIT-005). Until KIT-005 lands, scaffold with the existing archetypes and confirm the profile at `kit init`.
