# Audit: D8 trigger-to-suite matrix

- Snapshot date: 2026-12-26
- Status: **Documented (manual)**. Not a behavior audit or acceptance evidence.
- Scope: `agentic-sdlc-kit` origin/main `41a9756a`.

## Trigger matrix (acceptance §19.1)

| Trigger | Required suites | Owner | Evidence |
|---|---|---|---|
| Kit work contracts/schemas, work projection, policy/approval, evidence claims, catalog/indexing | Kit full verify + contract/invariant/policy/recovery tests; affected AE scenarios (AR-*) | Kit | Kit PR CI + run records |
| Intent taxonomy, capability registry/ranking, skill-pack content or pins | Kit routing/selection corpus and capability tests; re-evaluate affected fixtures | Kit | Kit CI + evaluation record |
| Execution provider, sandbox, cancellation/retry/recovery | Kit provider/recovery tests and AE-02/AE-07 recovery variants | Kit | Kit CI + AR-* |
| Agentic Mods host adapter, Kit pin or vendored provenance | Mods check.yml; vendored-sync.yml if plugins/provenance touched; Kit host-relevant scenarios | Mods | Mods PR CI + run record |
| AMK memory port/contract pin, schema/migration, provider path | AMK Ubuntu + Windows CI (memory-port, mem-018-conformance, security suites); Kit contract/MemoryPort tests | AMK | AMK PR CI + run record |
| Agentic runtime changes (only if audited/selected) | Runtime CI (lint/build/test, zod compat, package verify) + relevant Kit adapter tests | Runtime | Runtime PR CI + run record |
| Release/contract version change | Consumer pin migration PRs and their CI; no mixed-version claim without compatibility evidence | Kit + consumers | Consumer CI + coverage update |
| Evaluator/fixture or model/provider behavior change | Re-run affected scenarios/fixtures; contamination/overfitting review; add regression fixture | Kit | Updated AR-*, fixture manifest |

## Automation status

- **Manual**: This matrix is documented. Suites are run via existing CI workflows (`ci.yml`, `check.yml`, `vendored-sync.yml`).
- **Not yet automated**: Path-filtered CI jobs or a manual `workflow_dispatch` evaluation entry point. To be implemented in `WP-D8-TRIGGERS-01` if automation pays.
- **No production credentials or external effects.** Actions SHA-pinned, minimal `contents: read` permissions. Reuse existing CI rather than duplicating suites.

## Evidence

- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` section 8.
- `docs/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN.md` section 19.
- `docs/operations/universal-engineering-orchestration/work-packages/WP-D8-TRIGGERS-01-TRIGGER-MATRIX.md`.
