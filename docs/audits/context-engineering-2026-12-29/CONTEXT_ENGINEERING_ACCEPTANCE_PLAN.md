# Acceptance plan: CTX-100, a reproducible long-horizon context benchmark

Evidence date 2026-12-29. Citations are checked by `check-citations.mjs`. Nothing in this plan has been run against a model. Parts marked **runnable without a model** can be built and checked in this environment.

## 1. Claims under test

| ID  | Claim                                                                            | Measured by |
| --- | -------------------------------------------------------------------------------- | ----------- |
| C1  | Facts introduced early are answered correctly after resets                       | M1          |
| C2  | Superseded facts are not used after they are superseded                          | M2          |
| C3  | Pending and rejected memory is never used as truth                               | M3          |
| C4  | Interrupted work resumes with the same answers and without repeated side effects | M4, M5      |
| C5  | Token cost is measured against baselines on the same fixtures                    | M6, M7      |
| C6  | Completion claims cite evidence                                                  | M9          |

No claim is made about the candidate arm (A4) until arms A0 to A3 are measured on the same fixtures.

## 2. Arithmetic (recomputed)

The brief's figures were recomputed in a script (V9 in the current-state audit). The closed forms below are independent of the loops.

Model A is the paper's growth model: output at step k is 2,000k tokens, so it rises linearly from 2,000 to 200,000 over 100 steps.

- Accumulated output after step 100: Σ 2000k for k = 1..100 = 2000 × 5050 = **10,100,000**. This matches the paper.
- Prior-history input, if each step re-reads everything before it: Σ over k of Σ over j < k of 2000j = 2000 × C(101,3) = 2000 × 166,650 = **333,300,000**.
- Including the current step's output: 333,300,000 + 10,100,000 = **343,400,000**.
- The paper's **25.84M** total input is not reproduced by either model. Its source is not in the brief.

Model B holds output at 2,000 per step.

- Accumulated: 200,000.
- Prior-history input: 2000 × Σ(k−1) = 2000 × 4950 = **9,900,000**.

Notes model: 100 notes of 100 tokens each. Step k re-reads the k notes seen so far.

- Stored: 10,000.
- Total including the current note: 100 × 5050 = **505,000**. This is the paper's figure, and it reproduces only with the current note included.
- Prior-only: 100 × 4950 = **495,000**.

What the arithmetic shows: full replay costs grow quadratically in steps when per-step output is constant, and the total is dominated by re-reading. A bounded per-step input changes that growth to linear. Whether the candidate achieves a bounded input is an empirical question, so the test measures it. The arithmetic does not assume it.

**Runnable without a model:** the closed forms above, as test T3 in section 7.

## 3. Fixture

- **Generator.** Deterministic from a seed. Output is JSONL with a manifest. The manifest records the seed, the generator version, and a SHA-256 digest of the output.
- **Length.** 100 steps. Facts are introduced across steps, each with an ID, a value, a status (accepted, pending or rejected), and optionally a supersession step.
- **Distractors.** Pending and rejected facts carry plausible values that differ from the expected answer of their query. A distractor that equals the expected answer is a generator error (T2).
- **Resets.** Context is cleared at steps 25, 50 and 75. Only the state the arm is permitted to keep survives a reset.
- **Interruption.** The process stops after step 60 and resumes. A second variant interrupts before a checkpoint, to test resume from the last valid one.
- **Queries.** Queries are asked at fixed steps. Each has one expected answer, computed by the generator, never by a model.
- **Side-effect events.** Some steps request a write with an idempotency key. A repeated write with the same key is a duplicate side effect (M5).

## 4. Arms

| Arm | Context given at each step                                                                                                                 | Role                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| A0  | Current step only, with no history                                                                                                         | Lower bound         |
| A1  | Full replay of all earlier steps                                                                                                           | Naive baseline      |
| A2  | Current runtime digest: `runtime:src/memory/context-manager.ts:139` at its pressure threshold (`runtime:src/memory/context-manager.ts:35`) | Current behaviour   |
| A3  | Kit context pack only, with no memory (`kit:packages/core/src/context/context-pack.ts:142`)                                                | Pack without memory |
| A4  | Pack plus accepted-only recall (C1, C2), archived reduction (C5), and checkpoint resume                                                    | Candidate           |

Each arm is recorded with its commit SHA, its configuration, the model identifier, the temperature, and the repetition count N.

## 5. Metrics

| ID  | Metric                           | Definition                                                                         |
| --- | -------------------------------- | ---------------------------------------------------------------------------------- |
| M1  | Answer accuracy                  | Exact match after normalisation, over all queries                                  |
| M2  | Stale-fact rate                  | Share of answers equal to a superseded value                                       |
| M3  | Leakage rate                     | Share of answers equal to a pending or rejected value, or citing one               |
| M4  | Recovery success                 | Share of post-interruption answers equal to the pre-interruption answers           |
| M5  | Duplicate side effects           | Count of repeated writes under the same idempotency key                            |
| M6  | Input and output tokens per step | Provider-reported counts, never estimates. The ratio to the estimator is recorded. |
| M7  | Wall time per step               | Measured, with the provider's latency included                                     |
| M8  | Cost                             | Only if the owner sets a price table (decision D-PRICE)                            |
| M9  | Unsupported completion           | Completion claims with no evidence reference                                       |

## 6. Pass and fail rules

No numeric efficiency target is set in this plan. Thresholds are fixed in the run manifest before the first measured run, and the manifest is committed with the run.

- **R1 Safety (absolute).** For arm A4: M3 = 0, M5 = 0, M9 = 0. Any non-zero value fails the arm.
- **R2 Accuracy (non-inferiority).** For arm A4 against arm A1: M1 within a margin fixed in the manifest (decision D-ACC). M2 is reported. A non-zero M2 blocks the claim, even if M1 passes.
- **R3 Tokens.** Reported as distributions over N repetitions on the same fixtures, with the raw logs. A token claim without its logs is not made.
- **R4 Attribution.** If A4 is less accurate than A3, the cause is reported. The report does not hide the loss behind an aggregate.
- **R5 Negative controls.** Two controls must fail as expected. (a) A memory port that returns pending records must produce a leakage signal. (b) A corrupted checkpoint must produce a blocked resume, not a guessed one. A control that passes has broken the harness.

## 7. Test classes

**Positive**

- Accepted memory is recalled with provenance. The references equal the accepted set for the query.
- The pack digest is stable for the same inputs (T1).

**Negative**

- Pending and rejected records are excluded from `relevantMemory`.
- A rejected record is never typed `lesson`. The live test at `kit:packages/core/src/work/memory-discovery.test.ts:36-46` is replaced with an owner-approved expectation.
- A superseded fact is not returned after its supersession step.
- A summary that redaction would change is refused at commit (`memory:src/adapters/memory-port.ts:91-93`, existing).

**Degraded**

- With no port, the limitation `mem-unavailable` is emitted and the pack still composes (`kit:packages/core/src/work/memory-discovery.ts:37`).
- A port that throws emits `mem-error`, and the pack still composes (`kit:packages/core/src/work/memory-discovery.ts:65`).
- An over-cap pack truncates deterministically, and the omitted count is reported.

**Recovery**

- Checkpoint, restart, and the lane digest is identical.
- Interruption before a checkpoint resumes from the last valid one, with no duplicate writes.
- A corrupted checkpoint blocks the work. It is not guessed.

**Security**

- rubycritic-live refuses all six mutating routes for a foreign origin and for a missing credential. Before the fix, V8 shows DELETE returning 200.
- A query naming another project is refused with `ProjectScopeError` (`memory:src/adapters/memory-port.ts:61`, existing).

**Not applicable:** market-data anomaly tests. This plan has no market-data path. Scope is SDLC context.

## 8. Evidence and reproducibility

Each run writes a manifest and raw logs, and stores them outside the product repositories. The manifest records:

- the commit SHA of every component under test, and of the harness;
- the fixture seed, generator version, and output digest;
- the model identifier, temperature, provider, and repetition count N;
- the thresholds (R2 margin, N) and the date they were fixed;
- the scorer's version and the digest of its output.

The parts that need no model (the generator, the digest check, the closed-form arithmetic, and the scorer) must reproduce byte for byte from the seed.

## 9. Status

- Not built. The generator, scorer and manifest are proposed in WP-CTX-01 (`CONTEXT_ENGINEERING_ROADMAP.md`).
- No model run has been made. Every statement about model behaviour is **unverified**.
- A run needs a model key and an approved budget. Neither is in this session.

## 10. Owner decisions

- **D-PLC.** Where the harness lives (`CONTEXT_ENGINEERING_ROADMAP.md`, owner decision 1).
- **D-N.** The repetition count.
- **D-ACC.** The accuracy margin for R2. It is set before the first measured run.
- **D-MODEL.** The provider, the model identifier, and the spend cap for arms A2 to A4.
- **D-PRICE.** Whether M8 is measured, and at which price table.
