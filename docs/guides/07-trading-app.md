# Set up a trading app or bot

For Node- or Ruby-based trading applications: domain SDK installation, deterministic market-data/strategy/risk boundaries, simulation/paper mode and secret isolation.

## 1. Profile

```bash
kit inspect .
kit init .   # trading-app-node or trading-app-ruby profile
```

## 2. Non-negotiable safety boundary (ADR-ECO-008)

Decision authority stays outside the LLM. A trading project must have:

- Deterministic market-data ingestion with timestamp/interval validation.
- Deterministic indicator/strategy computation with fixture-based replay.
- Explicit separation of analysis, risk checks, order planning and order execution.
- Position sizing, leverage, exposure and loss-limit checks in deterministic code.
- Paper/simulation tests as the default integration environment.
- Exchange credentials isolated from tests, prompts, CI logs and model context.
- A hard policy boundary: a model-generated recommendation can never directly submit a live order.
- Audit records for signal, market snapshot, risk decision, order intent and execution result.

These checks belong in your project's policy pack and application code; the generic Kit does not embed exchange-specific business logic (plan I2).

## 3. Domain SDKs

Install the domain SDK you trade on (`binance-sdk`, `coindcx-sdk`, `dhanhq-sdk`, ...) as a published package, and require contract tests with market-data fixtures. Live exchange smoke tests are opt-in and never part of the mandatory offline CI.

## 4. CI

Deterministic CI (Node or Ruby reusable workflows) must pass without any model credentials. The CI Agent Action, if used, is advisory only.

## Rollback

Disable paper-mode → live trading via your own explicit, reviewed configuration change; CI and Kit integrations revert by unpinned workflow diffs.

## Status

- **Proposed:** `trading-app-node` / `trading-app-ruby` profiles (plan KIT-002) and the trading safeguards policy pack (plan I2). No pilot repository has completed onboarding yet.
