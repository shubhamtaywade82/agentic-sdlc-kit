# Project setup guides

The guide set for adopting the agentic SDLC ecosystem. Start with the [ecosystem overview and component chooser](01-ecosystem-overview.md); each remaining guide covers one project kind end to end: profile, verification, CI, release, and upgrade/rollback.

| # | Guide |
|---|---|
| 1 | [Ecosystem overview and component chooser](01-ecosystem-overview.md) |
| 2 | [Quickstart: adopt an existing project](02-quickstart-adopt-existing-project.md) |
| 3 | [Quickstart: create a new project](03-quickstart-new-project.md) |
| 4 | [Build and publish a TypeScript SDK](04-typescript-sdk.md) |
| 5 | [Build and publish a Ruby gem](05-ruby-gem.md) |
| 6 | [Set up a Rails application or API](06-rails-app.md) |
| 7 | [Set up a trading app or bot](07-trading-app.md) |
| 8 | [Set up a Next.js/React/Bun workbench](08-nextjs-workbench.md) |
| 9 | [Set up an agent runtime](09-agent-runtime.md) |
| 10 | [Install Agentic Mods and skill packs](10-mods-and-skill-packs.md) |
| 11 | [Install and configure CI Agent](11-ci-agent.md) |
| 12 | [Upgrade and troubleshoot](12-upgrade-and-troubleshoot.md) |
| — | [Linking the ecosystem to your AI assistant](linking-the-ecosystem.md) |

## Component selection table

| Project need | Required baseline | Optional integrations |
|---|---|---|
| TypeScript SDK/npm package | Kit Core + `node-typescript-sdk` profile + deterministic CI + npm-release-kit | CI Agent Action, skills, Agentic Mods, Ollama SDK if needed |
| Ruby gem | Kit Core + `ruby-gem` profile + Ruby CI/release contract | CI Agent Action, Ruby skills, `agent-runtime`/`ollama-client` if needed |
| Rails app/API | Kit Core + Rails profile + project-specific DB/test checks | Ruby skills, Agentic Mods, CI Agent, agent runtime |
| Trading app/bot | Kit Core + trading profile + deterministic simulation/risk checks + domain SDKs | CI Agent, runtime/LLM adapter for advisory tasks, skills/mods |
| Workbench | Kit Core + Next.js/React/Bun profile | React skills, Agentic Mods, browser-test workflow, CI Agent |
| Agent runtime/harness | Kit Core or documented protocol integration + runtime package | Ollama client, MCP adapters, skills/mods, CI Agent |
| General application | Kit Core + detected profile | Add only the integrations the project needs |

## Documentation quality gate

A guide is not complete until its install command, package name, Action input, CLI option or workflow reference has been run against the current release (plan H4). Each guide carries an explicit **verified** / **proposed** status block; nothing claims support for an integration that is only planned or structurally present.
