// plugins/sdlc-dashboard/src/services/kit-client.ts
//
// The only path from the kit to the pane. The pane runs the kit's own
// read-only command and validates the output against the contract; it never
// reads kit state files or derives SDLC state itself.

import { firstSnapshotViolation } from '../snapshot/guard';
import type { DashboardSnapshot } from '../snapshot/types';

export const KIT_SNAPSHOT_ARGV: readonly string[] = ['kit', 'dashboard', 'snapshot', '--json'];

export interface ProcessOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs an argument array (never a shell string) and resolves its output. */
export type ProcessRunner = (argv: readonly string[]) => Promise<ProcessOutput>;

export type KitReadResult =
  | { readonly ok: true; readonly snapshot: DashboardSnapshot }
  | { readonly ok: false; readonly message: string };

export async function readDashboardSnapshot(run: ProcessRunner): Promise<KitReadResult> {
  let output: ProcessOutput;
  try {
    output = await run(KIT_SNAPSHOT_ARGV);
  } catch (err) {
    return fail(`kit is not runnable: ${describe(err)}`);
  }
  if (output.exitCode !== 0) {
    const detail = firstLine(output.stderr) || 'no error output';
    return fail(`kit dashboard snapshot exited ${output.exitCode}: ${detail}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(output.stdout);
  } catch {
    return fail('kit dashboard snapshot printed output that is not JSON');
  }
  // A v1 document lacks the run and review sections this pane draws; refuse it by name.
  if (isObj(parsed) && parsed.schemaVersion === 1) {
    return fail('snapshot is schema v1; this pane reads v2: update the kit');
  }
  const violation = firstSnapshotViolation(parsed);
  if (violation !== null) return fail(`snapshot does not match schema v2 at ${violation}`);
  // The guard above is the proof: every field it checks is the field the type names.
  return { ok: true, snapshot: parsed as DashboardSnapshot };
}

function isObj(value: unknown): value is { schemaVersion?: unknown } {
  return typeof value === 'object' && value !== null;
}

function fail(message: string): KitReadResult {
  return { ok: false, message };
}

function firstLine(text: string): string {
  return text.split('\n').find((line) => line.trim().length > 0)?.trim() ?? '';
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
