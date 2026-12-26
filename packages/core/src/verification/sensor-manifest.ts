// packages/core/src/verification/sensor-manifest.ts
//
// Deterministic verification input (WP-AIDLC-VERIFY-INPUT-01).
//
// A sensor is a verification INPUT. It may produce a ScannerRunSummary or a
// VerificationReport check, but it never journals, mutates run state, decides
// completion, or overrides Kit policy.

import {
  Errors,
  type Result,
  type Check,
  type ScannerRunSummary,
  type SensorManifest,
  type SensorOutcome,
  sensorManifestSchema,
} from '@agentic-sdlc-kit/contracts';

export interface SensorExecutionResult {
  readonly timedOut: boolean;
  readonly elapsedMs: number;
  readonly timeoutMs: number;
  readonly spawnError?: string;
  readonly exitCode: number | null;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly signal?: string | null;
}

export interface SensorExecutor {
  run(command: readonly string[], timeoutMs: number): Promise<SensorExecutionResult>;
}

export interface ResolvedSensor {
  readonly manifest: SensorManifest;
}

export interface SensorRunResult {
  readonly sensorId: string;
  readonly outcome: SensorOutcome;
  readonly durationMs: number;
  readonly reason?: string;
  readonly required: boolean;
}

export interface SensorRunOutput {
  readonly manifest: SensorManifest;
  readonly result: SensorRunResult;
  readonly check: Check;
  readonly scannerSummary: ScannerRunSummary;
}

const TRUTH_TABLE_GRACE_MS = 1_000;

export function parseSensorManifest(raw: unknown): Result<SensorManifest> {
  const parsed = sensorManifestSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: Errors.contractInvalid(`sensor manifest invalid: ${parsed.error.message}`),
    };
  }
  return { ok: true, value: parsed.data };
}

export function resolveSensorManifests(
  manifests: readonly SensorManifest[],
  requestedIds: readonly string[],
): Result<SensorManifest[]> {
  const byId = new Map<string, SensorManifest>();
  for (const manifest of manifests) {
    if (byId.has(manifest.id)) {
      return {
        ok: false,
        error: Errors.contractInvalid(`duplicate sensor manifest id: ${manifest.id}`),
      };
    }
    byId.set(manifest.id, manifest);
  }

  const resolved: SensorManifest[] = [];
  for (const id of requestedIds) {
    const manifest = byId.get(id);
    if (!manifest) {
      return {
        ok: false,
        error: Errors.contractInvalid(`unknown sensor id: ${id}`),
      };
    }
    resolved.push(manifest);
  }
  return { ok: true, value: resolved };
}

export function classifySensorOutcome(execution: SensorExecutionResult): SensorOutcome {
  if (
    execution.timedOut &&
    execution.elapsedMs >= execution.timeoutMs - TRUTH_TABLE_GRACE_MS
  ) {
    return 'budget_override';
  }

  if (execution.spawnError) {
    return 'could_not_run';
  }

  if (execution.exitCode === 127) {
    return 'tool_unavailable';
  }

  if (execution.exitCode === 0) {
    let parsed: unknown;
    try {
      parsed = execution.stdout ? JSON.parse(execution.stdout) : undefined;
    } catch {
      return 'could_not_run';
    }
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'pass' in parsed &&
      typeof (parsed as { pass: unknown }).pass === 'boolean'
    ) {
      return (parsed as { pass: boolean }).pass ? 'passed' : 'failed';
    }
    return 'could_not_run';
  }

  if (execution.exitCode !== null) {
    return 'could_not_run';
  }

  return 'could_not_run';
}

export function sensorOutcomeToCheckStatus(outcome: SensorOutcome): 'passed' | 'failed' | 'skipped' | 'blocked' {
  switch (outcome) {
    case 'passed':
      return 'passed';
    case 'failed':
      return 'failed';
    case 'tool_unavailable':
      return 'skipped';
    case 'could_not_run':
    case 'budget_override':
      return 'blocked';
  }
}

export function sensorFailureReason(
  execution: SensorExecutionResult,
  outcome: SensorOutcome,
): string | undefined {
  if (outcome === 'budget_override') return 'budget-override';
  if (execution.spawnError) return execution.spawnError;
  if (execution.exitCode === 127) return 'tool-unavailable';
  if (execution.exitCode !== 0 && execution.exitCode !== null) {
    return `exit-${execution.exitCode}`;
  }
  if (execution.exitCode === 0) {
    try {
      const parsed = execution.stdout ? JSON.parse(execution.stdout) : undefined;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('pass' in parsed) ||
        typeof (parsed as { pass: unknown }).pass !== 'boolean'
      ) {
        return 'bad-output';
      }
    } catch {
      return 'bad-output';
    }
  }
  return undefined;
}

export function sensorOutcomeToScannerStatus(
  outcome: SensorOutcome,
): 'passed' | 'failed' | 'warn' | 'skipped' | 'not_applicable' {
  switch (outcome) {
    case 'passed':
      return 'passed';
    case 'failed':
      return 'failed';
    case 'tool_unavailable':
    case 'could_not_run':
    case 'budget_override':
      return 'skipped';
  }
}

export function toSensorCheck(
  manifest: SensorManifest,
  result: SensorRunResult,
): Check {
  return {
    id: manifest.id,
    status: sensorOutcomeToCheckStatus(result.outcome),
    required: result.required,
    command: manifest.command,
    durationMs: result.durationMs,
    evidence: [`sensor:${manifest.id}`],
    ...(result.reason ? { errors: [result.reason] } : {}),
  };
}

export function toScannerRunSummary(
  manifest: SensorManifest,
  result: SensorRunResult,
): ScannerRunSummary {
  return {
    scannerId: manifest.id,
    status: sensorOutcomeToScannerStatus(result.outcome),
    findingCount: 0,
    command: manifest.command,
    durationMs: result.durationMs,
    ...(result.reason ? { reason: result.reason } : {}),
    required: result.required,
  };
}

export async function runSensor(
  manifest: SensorManifest,
  executor: SensorExecutor,
  options: { readonly timeoutMs?: number } = {},
): Promise<Result<SensorRunOutput>> {
  const timeoutMs = options.timeoutMs ?? (manifest.timeoutSeconds ?? 30) * 1000;

  let execution: SensorExecutionResult;
  try {
    execution = await executor.run(manifest.command, timeoutMs);
  } catch (error) {
    execution = {
      timedOut: false,
      elapsedMs: 0,
      timeoutMs,
      spawnError: error instanceof Error ? error.message : String(error),
      exitCode: null,
    };
  }

  const outcome = classifySensorOutcome({
    ...execution,
    timeoutMs,
  });

  const reason = sensorFailureReason(execution, outcome);

  const finalResult: SensorRunResult = {
    sensorId: manifest.id,
    outcome,
    durationMs: execution.elapsedMs,
    ...(reason ? { reason } : {}),
    required: manifest.defaultSeverity === 'blocking',
  };

  const check = toSensorCheck(manifest, finalResult);
  const scannerSummary = toScannerRunSummary(manifest, finalResult);

  return {
    ok: true,
    value: {
      manifest,
      result: finalResult,
      check,
      scannerSummary,
    },
  };
}

// Re-export the contract enum type surface for convenience.
export type { SensorOutcome } from '@agentic-sdlc-kit/contracts';