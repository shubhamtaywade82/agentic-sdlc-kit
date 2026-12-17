# MIG-003 — Contract identifier inventory (read-only)

Canonical target: agentic-sdlc://
Legacy (read-compatible): nemesis://

## Observed legacy identifiers

- nemesis:// (docs/specifications, guides, ADR references)
- .nemesis/ configuration directories (ci-agent, guides)
- createNemesis (docs/architecture program only; not implemented)
- NEMESIS_* env references (docs/guides)
- NEM-* feature IDs (docs/specifications, plans)

## Notes

No implementation changes. Identifiers remain as-is. Normalization/aliasing to be defined before MIG-003 implementation.
