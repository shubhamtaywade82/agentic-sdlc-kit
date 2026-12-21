# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in. In multi-context repos, also check `src/<context>/docs/adr/` for context-scoped decisions.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

Single-context repo (most repos):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Multi-context repo (presence of `GLOSSARY-MAP.md` at the root):

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← system-wide decisions
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← context-specific decisions
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_

## Universal Engineering Orchestration (UEO) glossary

- **Activity:** A developer-facing engineering outcome (e.g., explanation, defect repair). Defined in COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md.
- **Intent:** A classified statement of what the developer wants; drives recipe selection. In code, a ranked list of `WORK_KINDS` (`packages/contracts/src/work/index.ts`), the canonical vocabulary; WORK_INTENT_TAXONOMY.md describes it.
- **Work:** The governed unit of orchestration; carries identity, context, plan, execution, evidence, outcome. Defined in UNIVERSAL_WORK_ORCHESTRATION.md.
- **Recipe:** A proportional workflow pattern for an activity; not a workflow engine. Defined in ADAPTIVE_WORKFLOW_RECIPES.md.
- **Capability:** A discoverable skill/tool/provider/agent with a descriptor. Defined in CAPABILITY_DISCOVERY_AND_ROUTING.md.
- **Evidence:** Artifacts supporting claims; completion requires evidence, not process completion. Defined in UNIVERSAL_WORK_CONTRACTS.md and GOVERNANCE_AND_AUTONOMY_MODEL.md.
- **Support:** Declared only with current acceptance, ownership, compatibility, rollback, and support evidence. Defined in README.md §6.6.
