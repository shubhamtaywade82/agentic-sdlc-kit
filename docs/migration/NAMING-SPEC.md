# MIG-002 — Canonical naming specification (draft)

Canonical identity: Agentic SDLC
Architecture namespace: agentic-sdlc
Contract namespace: agentic-sdlc://
Configuration namespace: .agentic-sdlc/
Environment prefix: AGENTIC_SDLC_

Legacy identity NEMESIS remains a compatibility identity. Historical IDs, tags, and data are preserved.

Naming rules:
- Product branding: Agentic SDLC
- Source identifiers: camelCase canonical, legacy alias retained
- Packages: unchanged scope until separate decision
- Environment: AGENTIC_SDLC_* with NEMESIS_* fallback
- URI: agentic-sdlc:// with nemesis:// readable
- Config: .agentic-sdlc/ with .nemesis/ dual discovery
- CLI/routes: canonical + legacy alias
