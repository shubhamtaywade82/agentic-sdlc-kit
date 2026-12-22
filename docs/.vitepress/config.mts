import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'Agentic SDLC Kit',
  description: 'Runtime-independent Agentic Software Development Lifecycle engine and toolkit',
  base: '/agentic-sdlc-kit/',

  themeConfig: {
    logo: undefined,
    siteTitle: 'Agentic SDLC Kit',

    nav: [
      { text: 'Guide', link: '/HOST_INTEGRATIONS' },
      { text: 'Workflows', link: '/workflows/WORKFLOWS' },
      { text: 'Architecture', link: '/architecture/ARCHITECTURE' },
      { text: 'Contracts', link: '/contracts/CONTRACTS' },
      { text: 'ADRs', link: '/adr/ADR-0001-typescript-primary-language' },
      {
        text: 'v1.21.0',
        items: [
          { text: 'Changelog / Release Notes', link: 'https://github.com/shubhamtaywade82/agentic-sdlc-kit/releases' },
          { text: 'Contributing', link: 'https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/CONTRIBUTING.md' },
        ],
      },
    ],

    sidebar: [
      {
        text: 'Getting Started',
        items: [
          { text: 'Host Integrations (Claude, Cursor, AGY, CI)', link: '/HOST_INTEGRATIONS' },
          { text: 'Skills Packs (ruby/node/react)', link: '/skills/SKILL_PACKS' },
          { text: 'Product Vision & Non-Goals', link: '/product/PRODUCT' },
          { text: 'System Requirements', link: '/requirements/REQUIREMENTS' },
          { text: 'Roadmap & Milestones', link: '/roadmap/ROADMAP' },
        ],
      },
      {
        text: 'Workflows & Engineering Process',
        items: [
          { text: 'Lifecycle Workflows & State Machines', link: '/workflows/WORKFLOWS' },
          { text: 'Testing & Verification Strategy', link: '/testing/TESTING' },
        ],
      },
      {
        text: 'Architecture & Governance',
        items: [
          { text: 'Monorepo Architecture & Invariants', link: '/architecture/ARCHITECTURE' },
          { text: 'Zod Contracts & Domain Schemas', link: '/contracts/CONTRACTS' },
          { text: 'Module Catalog & Boundaries', link: '/modules/MODULES' },
          { text: 'Security Model & Threat Boundaries', link: '/security/SECURITY' },
        ],
      },
      {
        text: 'Guides',
        collapsed: true,
        items: [
          { text: 'Ecosystem overview and component chooser', link: '/guides/01-ecosystem-overview' },
          { text: 'Quickstart: adopt an existing project', link: '/guides/02-quickstart-adopt-existing-project' },
          { text: 'Quickstart: create a new project', link: '/guides/03-quickstart-new-project' },
          { text: 'Build and publish a TypeScript SDK', link: '/guides/04-typescript-sdk' },
          { text: 'Build and publish a Ruby gem', link: '/guides/05-ruby-gem' },
          { text: 'Set up a Rails application or API', link: '/guides/06-rails-app' },
          { text: 'Set up a trading app or bot', link: '/guides/07-trading-app' },
          { text: 'Set up a Next.js/React/Bun workbench', link: '/guides/08-nextjs-workbench' },
          { text: 'Set up an agent runtime', link: '/guides/09-agent-runtime' },
          { text: 'Install Agentic Mods and skill packs', link: '/guides/10-mods-and-skill-packs' },
          { text: 'Install and configure CI Agent', link: '/guides/11-ci-agent' },
          { text: 'Upgrade and troubleshoot', link: '/guides/12-upgrade-and-troubleshoot' },
          { text: 'Rails code intelligence', link: '/guides/13-rails-code-intelligence' },
          { text: 'Ruby & Rails First-Class Code Review Guide', link: '/guides/ruby-rails-code-review' },
        ],
      },
      {
        text: 'Universal Engineering Orchestration (UEO)',
        collapsed: true,
        items: [
          { text: 'UEO README (canonical)', link: '/architecture/universal-engineering-orchestration/README' },
          { text: 'Product Vision', link: '/architecture/universal-engineering-orchestration/ECOSYSTEM_PRODUCT_VISION' },
          { text: 'Universal Work Orchestration', link: '/architecture/universal-engineering-orchestration/UNIVERSAL_WORK_ORCHESTRATION' },
          { text: 'Implementation Roadmap', link: '/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP' },
          { text: 'Acceptance & Evaluation', link: '/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN' },
        ],
      },
      {
        text: 'Architecture Decision Records (ADRs)',
        collapsed: true,
        items: [
          { text: 'ADR-0001: TypeScript as the primary language', link: '/adr/ADR-0001-typescript-primary-language' },
          { text: 'ADR-0002: pnpm workspaces for the monorepo', link: '/adr/ADR-0002-pnpm-workspaces' },
          { text: 'ADR-0003: Modular monorepo architecture', link: '/adr/ADR-0003-modular-monorepo' },
          { text: 'ADR-0004: The core is runtime-independent', link: '/adr/ADR-0004-runtime-independent-core' },
          { text: 'ADR-0005: Claude Code as the first runtime adapter', link: '/adr/ADR-0005-claude-code-first-adapter' },
          { text: 'ADR-0006: Independently installable plugins; vertical slices, not one-shot generation', link: '/adr/ADR-0006-independently-installable-plugins' },
          { text: 'ADR-0007: Shared contracts as the workflow engine; Markdown + validated structured metadata as persistent artifacts', link: '/adr/ADR-0007-shared-contracts-workflow-engine' },
          { text: 'ADR-0008: `.ai-kit/project.yml` as project configuration', link: '/adr/ADR-0008-project-yml-configuration' },
          { text: 'ADR-0009: Explicit approval and least privilege; the kit is not an OS sandbox', link: '/adr/ADR-0009-explicit-approval-least-privilege' },
          { text: 'ADR-0010: One implementation engine, many workflow entry points', link: '/adr/ADR-0010-one-engine-many-entry-points' },
          { text: 'ADR-0011: Shared security contracts before Mods', link: '/adr/ADR-0011-shared-security-contracts-before-mods' },
          { text: 'ADR-0012: Separate bug-fix and refactoring state machines; do not merge', link: '/adr/ADR-0012-separate-bugfix-refactor-state-machines' },
          { text: 'ADR-0013: CLI commands and slash commands are distinct; not interchangeable', link: '/adr/ADR-0013-cli-vs-slash-commands-distinct' },
          { text: 'ADR-0014: Mod SDK as the runtime-adapter layer', link: '/adr/ADR-0014-mod-sdk-as-runtime-adapter' },
          { text: 'ADR-0015: Four focused runtime Mods; no Mod-per-task', link: '/adr/ADR-0015-four-focused-runtime-mods' },
          { text: 'ADR-0016: Self-evolution engine as a separate subsystem; never unrestricted', link: '/adr/ADR-0016-self-evolution-engine-separate-subsystem' },
          { text: 'ADR-0017: Two learning loops — fast (per-task) and slow (periodic evolution)', link: '/adr/ADR-0017-two-learning-loops' },
          { text: 'ADR-0018: Adopting Matt Pocock\'s engineering practices — evidence-gated TDD, honest reporting, and calibrated memory', link: '/adr/ADR-0018-adopting-pocock-practices' },
          { text: 'ADR-0019: Hybrid execution model — additive agent orchestration around the existing deterministic workflow engine', link: '/adr/ADR-0019-hybrid-execution-model' },
          { text: 'ADR-0020: Agent capability and permission boundary — one policy source, two enforcement points', link: '/adr/ADR-0020-agent-capability-and-permission-boundary' },
          { text: 'ADR-0021: Host-driven agent protocol — `kit next`, the execution journal, and Tier C conformance', link: '/adr/ADR-0021-host-driven-agent-protocol' },
          { text: 'ADR-0022: Test-strength evidence — mutation testing in the TDD evidence chain', link: '/adr/ADR-0022-test-strength-evidence' },
          { text: 'ADR-0023: Engineering Constitution — one rule model, ratcheted enforcement', link: '/adr/ADR-0023-engineering-constitution' },
          { text: 'ADR-0024: Local runtime, persistence, and the agentic-mods boundary', link: '/adr/ADR-0024-local-runtime-and-persistence' },
          { text: 'ADR-0025: Consolidate engineering memory into `EngineeringMemoryEntry`', link: '/adr/ADR-0025-engineering-memory-consolidation' },
          { text: 'ADR-0026: Learning events are privacy-safe; memory candidates expire unless reviewed', link: '/adr/ADR-0026-learning-events-and-candidate-expiry' },
          { text: 'ADR-0027: Cross-repository knowledge sharing is opt-in, explicit, and dry-run first', link: '/adr/ADR-0027-cross-repository-knowledge-sharing' },
          { text: 'ADR-0028: Continuous repository improvement (`kit improve`): two targets, privacy by construction, one engine', link: '/adr/ADR-0028-continuous-repository-improvement' },
          { text: 'ADR-0029: MCP integration architecture — SDK v2, the external-tool broker, and the server ecosystem', link: '/adr/ADR-0029-mcp-integration-architecture' },
          { text: 'ADR-0030: Learned rules graduate only on a hold-out bench delta, and retire on sustained regression', link: '/adr/ADR-0030-learned-rule-graduation' },
          { text: 'ADR-0031: Project agent memory plane has one authority, derived search, and opt-in embeddings', link: '/adr/ADR-0031-project-agent-memory-plane' },
          { text: 'ADR-0032: First-Class Evidence-Gated Code Review', link: '/adr/ADR-0032-first-class-code-review' },
          { text: 'ADR-0033: Hash-locked acceptance criteria with a human-only re-lock', link: '/adr/ADR-0033-acceptance-criteria-hash-lock' },
          { text: 'ADR-0034: Stop-hook quality gate', link: '/adr/ADR-0034-stop-hook-quality-gate' },
          { text: 'ADR-0035: Session-start context injection', link: '/adr/ADR-0035-session-start-context-injection' },
          { text: 'ADR-0036: Budget ceilings in NextAction', link: '/adr/ADR-0036-budget-ceilings-in-next-action' },
          { text: 'ADR-0037: Gap/attempt memory with stuck detection', link: '/adr/ADR-0037-gap-attempt-memory' },
          { text: 'ADR-0045: First-party stack packs and the generic code-intelligence command', link: '/adr/ADR-0045-first-party-stack-packs' },
          { text: 'ADR-ECO-001: Canonical repository ownership', link: '/adr/ADR-ECO-001-canonical-repository-ownership' },
          { text: 'ADR-ECO-002: CI Agent consolidation into the standalone product', link: '/adr/ADR-ECO-002-ci-agent-consolidation' },
          { text: 'ADR-ECO-003: Kit / Agentic Mods boundary', link: '/adr/ADR-ECO-003-kit-mods-boundary' },
          { text: 'ADR-ECO-004: npm publication authority', link: '/adr/ADR-ECO-004-npm-publication-authority' },
          { text: 'ADR-ECO-005: Shared machine-readable ecosystem registry', link: '/adr/ADR-ECO-005-shared-ecosystem-registry' },
          { text: 'ADR-ECO-006: Project kind is separate from technology stack', link: '/adr/ADR-ECO-006-project-kind-vs-stack' },
          { text: 'ADR-ECO-007: Compatibility policy and immutable pins', link: '/adr/ADR-ECO-007-compatibility-and-pins' },
          { text: 'ADR-ECO-008: AI execution boundary', link: '/adr/ADR-ECO-008-ai-execution-boundary' },
        ],
      },
    ],

    search: {
      provider: 'local',
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/shubhamtaywade82/agentic-sdlc-kit' },
    ],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 Agentic SDLC Kit Contributors',
    },
  },
})
