# ADR-0034: Execution Isolation Driver for Verification Runs

Status: accepted (2026-12-11)

## Context

Issue #49 asks for per-run execution isolation: verification commands currently run with the host
process's full permissions, which caps how much autonomy the policy engine can responsibly grant.
`docs/security/SECURITY.md` §4 says so explicitly: real isolation must come from OS-level controls.

Roadmap Phase 8 landed the static half of this: the `ExecutionProfile` contract
(`packages/contracts/src/execution/execution-profile.ts`), the hardened container argv builder
(`packages/core/src/execution/container-argv.ts`), the runtime probe, the fail-closed
`decideExecution`, and the `kit doctor` isolation check. What was missing: nothing ever
**executed** through the driver — `ProcessVerificationRunner` spawned on the host regardless of
the profile, and `kit verify` had no way to opt in. This ADR records the wiring decisions.

## Decision

1. **One seam, one plan.** `ProcessVerificationRunner` accepts an `IsolationRequest`
   (`{ profile, workspace, decision }`). `planExecution` resolves it once per run into exactly one
   of: host, container, or refusal — pure, no probing, no spawning. Every command in the run
   follows the same plan.
2. **Container routing.** In container mode each configured command becomes
   `containerRunArgv(...)` — the argv builder's security choices are fixed there (read-only rootfs,
   `--cap-drop ALL`, `no-new-privileges`, pids limit, workspace as the only bind mount,
   `tmpfs /tmp` noexec, digest-pinned image) — and executes through the same settlement machinery
   as host commands: `shell: false`, one process group, bounded output. The effective timeout is
   `min(command timeout, profile timeoutSeconds)`. The report records the **configured** command
   and an `isolation:` evidence line, so a report always says where its evidence ran. A
   task-targeted `runCommand` result carries the same line as its `isolation` field, so Red
   evidence says where it ran too.
3. **`kit verify --isolated` fails closed in every branch.** No execution profile → refuse. Host
   profile → refuse. Invalid profile → refuse with the parse error. Unreachable runtime → refuse
   (`Refusing to run on the host`). Advisory profiles (`requireIsolation: false`) do **not** fall
   back to host under the explicit flag either: the flag is an operator demand for isolation.
   Plain `kit verify` without the flag is unchanged — host execution; isolation is opt-in.
4. **`network: allowlist` is refused, not bridged.** `containerRunArgv` maps `allowlist` to a
   plain bridge network, which allows **all** outbound traffic. Running that while the profile
   promises `allowedHosts` would be a silently weaker profile — the exact failure mode
   `profile-file.ts` exists to prevent. `network: none` is the only runnable network mode in v1;
   the allowlist driver (per-run network namespace with egress rules) is the next increment.
5. **One shared probe.** `probeContainerRuntime` (core) serves both `kit doctor` and
   `kit verify --isolated`, so the two views of "is the runtime reachable" cannot drift.

## Honest boundaries

- **No ambient environment crosses.** The container receives no env vars by default; nothing is
  passed unless a future increment passes it explicitly. Credentials therefore do not leak into
  verification containers.
- **Timeout kills the client, not necessarily the container.** On timeout the kit kills the
  container *CLI client* (SIGTERM → SIGKILL on the process group). Docker does not forward
  signals to non-TTY containers, so the container can outlive the client. This is a documented
  limitation, not a claim of reaping; a reaper (`--rm` + stop-timeout semantics, or a detach/wait
  driver) is future work. Podman forwards signals in the foreground case.
- **Not a kernel sandbox.** Container isolation reduces risk; it does not stop kernel-level
  attacks or a malicious image. The contract enforces digest pinning; trusting the registry that
  serves the digest remains the operator's call.
- **Overhead is unmeasured.** Isolation stays opt-in (`kind: host` default) until #46's benchmark
  measures the cost. No default flips without that evidence.

## Consequences

- `kit verify --isolated` with a declared container profile now runs real verification inside the
  container; `kit feature ... verify` honoring the profile automatically is a follow-up, as is the
  allowlist network driver.
- Fail-closed is user-visible: every refusal is a message with a reason, an exit code, and no
  partial run.
- SECURITY.md gains the boundary subsection that matches this ADR (§4.1).
