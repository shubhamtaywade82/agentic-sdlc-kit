# ADR-0064: Agent-Derived, Evidence-Gated Clarification

## Status
Accepted

## Context
The clarification gate (Discovery & Clarification) used a static bank of 13 questions scoped by project stack. Many questions were irrelevant to the specific feature (e.g., asking about database schema changes for a frontend-only feature). Agents filled in drafts for blocking questions but still showed all bank questions as forms, creating unnecessary friction. There was no mechanism for an agent to attest "no open ambiguity" and proceed without human interaction.

## Decision
Replace the static question bank with questions the agent derives from the actual task:

1. **Questions are proposed by the agent**, each carrying `rationale` + validated `evidence` refs (path:line). No question without evidence — this is the deterministic filter against irrelevant interrogations.
2. **Zero ambiguity → attestation**: the agent records a no-open-questions attestation (questions: [] + non-empty basis). Gate opens; zero forms shown.
3. **Blocking questions remain human-cleared**: an agent never answers its own blocking question (exit 3).
4. **Relevance enforced by evidence-triggered coverage check**: if plan evidence touches migrations → schema question required; auth files → auth question; external calls → production question. Triggered by evidence, never by default.
5. **v1 records keep legacy bank-scoped path** (backward compat). New features use v2.

## Consequences
- New features go through AWAITING_PROPOSAL state before any human form
- The question bank is demoted to legacy-only (v1 records)
- Agents must propose questions with evidence or attest no ambiguity
- Runtime guards (sdlc-guard, secret-guard) remain independent

## Alternatives Considered
- Keep static bank but make questions optional: rejected — doesn't address the core problem of irrelevant questions
- Agent answers all questions: rejected — laundering assumptions, not clarification
