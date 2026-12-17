# Skill Effectiveness Evaluation

Status: proposed contract (2026-12-17). Follows the baseline-versus-skill measurement model
documented by Tessl's skill evaluation approach.

## Goal

A skill passing structural validation does not prove it improves code quality. Every skill must be
measured by running identical benchmark tasks with and without the skill selected, then comparing
outcomes.

## Method

For each skill under evaluation:

1. Select a set of representative repository tasks (realistic, non-trivial).
2. Run each task twice with the same model and prompt:
   - Baseline: no skill loaded.
   - Treatment: skill loaded.
3. Repeat each run multiple times to account for model variance.
4. Score both runs against the same criteria.

## Metrics

- Requirement compliance and behavioral correctness.
- Test quality and regression resistance.
- Security and architecture violations.
- Agent attempts and unnecessary tool calls.
- Token consumption and latency.
- Skill-routing precision and recall (false positives / false negatives).

## Reporting

Report the delta attributable to the skill, not absolute scores. A skill that does not improve
outcomes (or degrades them) must be revised or retired before release.

## Implementation foundation

- Ruby/Rails pack: `ruby-agent-skills` evals and benchmark fixtures.
- React pack: `react-agent-skills` evals, `benchmarks/`, `FIXTURE_EVALUATION_SCHEMA.md`.
- Node pack: `node-agent-skills` evals and fixtures.

Cross-pack conformance: `docs/CROSS_PACK_SCHEMA.md` (node/react/ruby).
