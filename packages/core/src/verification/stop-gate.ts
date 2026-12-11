// packages/core/src/verification/stop-gate.ts
//
// PORT-2 (from the cursor-kit synthesis): the stop-hook quality gate.
// On agent stop, run the active project's verification commands (test,
// lint, typecheck — build opt-in), feed the last slice of the failures
// back to the model as one message, digest failure output so a
// DIFFERENT failure counts as progress and an identical one does not,
// and skip the whole gate when the tree+commands fingerprint is
// unchanged since the last recorded attempt (stop-gate.py:135-162 in
// the cursor kit; the portable equivalent on the kit's substrate).
//
// Honest scope (ADR-0034): the kit runs the checks through the same
// argv-array, shell:false, bounded runner as every other gate, and it
// decides the FEEDBACK — but the host's stop-hook contract decides
// whether the block takes effect. The Claude plugin registers the
// classic Stop command hook (the official mods turn.complete is
// observe-only), which supports { decision: 'block', reason } on stdout
// and exit 0; `kit stop-gate --stop-hook` emits exactly that.
//
// The gate NEVER invents authority the phase gates do not have: it does
// not journal, does not change run state, and a stop-gate pass is NOT
// phase evidence. It is the between-phases temporal coverage the phase
// gates structurally cannot provide (they run when the agent calls
// them; the stop hook runs when the agent STOPS).

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  Errors,
  type ProjectProfile,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';
import { ProcessVerificationRunner, type ProcessResult } from './process-runner.js';

const execFileAsync = promisify(execFile);

/** Feedback budget: the last slice of the failures, never a firehose. */
export const STOP_GATE_FEEDBACK_CAP = 1500;

/** Categories the gate runs by default; build is opt-in (`stopGate.build`). */
export const STOP_GATE_CATEGORIES = ['test', 'lint', 'typecheck'] as const;
export type StopGateCategory = (typeof STOP_GATE_CATEGORIES)[number] | 'build';

/** Maximum attempts recorded per fingerprint before the gate goes quiet. */
export const STOP_GATE_MAX_ATTEMPTS = 3;

export interface StopGateRecord {
  readonly schemaVersion: 1;
  /** The fingerprint this attempt ran against (null when git was unavailable). */
  readonly fingerprint: string | null;
  /** SHA-256 over the concatenated per-check output digests of THIS attempt. */
  readonly outputDigest: string;
  /** When the attempt ran (ISO timestamp). */
  readonly at: string;
  /** Number of attempts against this fingerprint, this one included. */
  readonly attempts: number;
  /** Whether this attempt's checks all passed. */
  readonly passed: boolean;
}

export type StopGateProgress = 'first' | 'progress' | 'stuck' | 'regressed';

export interface StopGateCheckResult {
  readonly category: StopGateCategory;
  readonly command: readonly string[];
  readonly exitCode: number | null;
  /** Bounded combined output. */
  readonly output: string;
  readonly passed: boolean;
  /** SHA-256 of the bounded output — the progress digest unit. */
  readonly digest: string;
}

export interface StopGateOutcome {
  /** 'skipped' when the fingerprint is unchanged (nothing to say). */
  readonly verdict: 'passed' | 'failed' | 'skipped';
  /** True when the tree+commands state differs from the last recorded attempt. */
  readonly changed: boolean;
  /** The fingerprint this attempt ran against; null when git was unavailable. */
  readonly fingerprint: string | null;
  readonly checks: readonly StopGateCheckResult[];
  /** 'stuck' after an identical failure; 'regressed' after a pass then fail. */
  readonly progress: StopGateProgress | null;
  /** Attempts recorded against this fingerprint, this attempt included. */
  readonly attempts: number;
  /** The feedback message for the model (empty when verdict is 'skipped'). */
  readonly feedback: string;
}

export function stopGateRecordPath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate.json');
}

/** SHA-256 hex of a string. */
function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * The tree+commands fingerprint: HEAD commit, the `git status --porcelain`
 * snapshot, and the exact commands the gate runs (so a profile change
 * re-arms the gate). NULL when git is unavailable (no repo, missing
 * binary): the gate then never skips, which is the fail-safe direction —
 * an unverifiable tree always gets checked.
 */
export async function fingerprintTree(
  projectRoot: string,
  commands: readonly (readonly string[])[] = [],
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  let head: string;
  let status: string;
  try {
    const headRes = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: projectRoot });
    head = headRes.stdout.trim();
    const statusRes = await execFileAsync('git', ['status', '--porcelain'], { cwd: projectRoot });
    // The kit's own state root (journal, records — including THIS gate's
    // record) must not re-arm the gate it just wrote: strip every status
    // line that points inside it. Git lists an untracked directory as
    // its OUTERMOST untracked ancestor, so `kit-state/<proj>-<hash>/` may
    // appear as `?? kit-state/` — filter by every prefix of the
    // repo-relative state-root path, and drop the line entirely when the
    // state root lives outside the repository (nothing to strip then).
    const stateRoot = kitStateRoot(projectRoot, env);
    const rel = path.relative(projectRoot, stateRoot).split(path.sep).join('/');
    const excluded: string[] = [];
    if (rel !== '' && !rel.startsWith('../')) {
      const segments = rel.split('/');
      for (let i = 1; i <= segments.length; i++) {
        excluded.push(segments.slice(0, i).join('/'));
      }
    }
    status = statusRes.stdout
      .split('\n')
      .filter((line) => {
        const trimmed = line.trimEnd();
        if (trimmed === '') return false;
        const rest = trimmed.slice(3);
        const target = rest.includes(' -> ') ? rest.split(' -> ')[1]! : rest;
        return !excluded.some((prefix) => target === prefix || target.startsWith(`${prefix}/`));
      })
      .join('\n');
  } catch {
    return null;
  }
  const commandsText = commands.map((c) => c.join('\u0000')).join('\u0001');
  return sha256(`${head}\u0001${status}\u0001${commandsText}`);
}

/** Categories the gate runs: the three defaults, plus build when opted in. */
export function stopGateCategories(profile: ProjectProfile): StopGateCategory[] {
  const cats: StopGateCategory[] = [...STOP_GATE_CATEGORIES];
  if (profile.stopGate?.build === true) cats.push('build');
  return cats;
}

/** The exact commands the gate would run, in order — also the fingerprint input. */
export function stopGateCommands(
  profile: ProjectProfile,
): ReadonlyArray<{ category: StopGateCategory; command: readonly string[] }> {
  const out: Array<{ category: StopGateCategory; command: readonly string[] }> = [];
  for (const category of stopGateCategories(profile)) {
    for (const cmd of profile.commands[category] ?? []) {
      out.push({ category, command: cmd });
    }
  }
  return out;
}

/** Read the last recorded attempt; null when none exists. Corrupt = error. */
export async function readStopGateRecord(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<StopGateRecord | null>> {
  const file = stopGateRecordPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return { ok: true, value: null };
    return {
      ok: false,
      error: Errors.internal('cannot read the stop-gate record', { file }, cause),
    };
  }
  try {
    const record = JSON.parse(text) as StopGateRecord;
    if (
      typeof record !== 'object' ||
      record === null ||
      typeof record.outputDigest !== 'string' ||
      typeof record.at !== 'string' ||
      typeof record.attempts !== 'number' ||
      typeof record.passed !== 'boolean' ||
      !('fingerprint' in record)
    ) {
      return {
        ok: false,
        error: Errors.contractInvalid(`stop-gate record is malformed at ${file}`),
      };
    }
    return { ok: true, value: record };
  } catch (cause) {
    return {
      ok: false,
      error: Errors.contractInvalid(`stop-gate record is not valid JSON at ${file}`, undefined, cause),
    };
  }
}

async function writeStopGateRecord(
  projectRoot: string,
  record: StopGateRecord,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const file = stopGateRecordPath(projectRoot, env);
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}

/**
 * Compose the one-message feedback: the verdict line, then the capped
 * last slice of each failing check's output. The message names the
 * commands by their argv, so the model can re-run exactly what failed.
 */
export function formatStopGateFeedback(outcome: StopGateOutcome): string {
  if (outcome.verdict === 'skipped') return '';
  const lines: string[] = [];
  if (outcome.verdict === 'passed') {
    lines.push(
      `kit stop-gate: PASSED — test/lint/typecheck are green (${outcome.checks.length} command${outcome.checks.length === 1 ? '' : 's'}).`,
    );
    if (outcome.progress !== null) lines.push(`This run is a different state from the last (progress).`);
    return lines.join('\n');
  }
  const failing = outcome.checks.filter((c) => !c.passed);
  lines.push(
    `kit stop-gate: ${failing.length} of ${outcome.checks.length} check${outcome.checks.length === 1 ? '' : 's'} still failing — the work is not done; continue and fix them.`,
  );
  if (outcome.progress === 'stuck') {
    lines.push(
      `The failing output is IDENTICAL to the previous attempt (${outcome.attempts} in a row): repeating the same change did not work — try a different approach.`,
    );
    if (outcome.attempts >= STOP_GATE_MAX_ATTEMPTS) {
      lines.push(
        `${outcome.attempts} identical failures in a row: stop retrying, summarize what you tried, and ask a human for direction.`,
      );
    }
  } else if (outcome.progress === 'regressed') {
    lines.push('The previous attempt PASSED these checks: this change regressed them — revisit the latest edits.');
  } else if (outcome.progress === 'progress') {
    lines.push('The failing output CHANGED since the last attempt: the failure moved — keep going.');
  } else if (outcome.progress === 'first') {
    lines.push('First recorded attempt against this tree.');
  }
  for (const check of failing) {
    const head = `── ${check.category}: ${check.command.join(' ')} (exit ${check.exitCode ?? 'n/a'})`;
    const tail = capOutput(check.output);
    lines.push(tail ? `${head}\n${tail}` : head);
  }
  return lines.join('\n');
}

function capOutput(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= STOP_GATE_FEEDBACK_CAP) return trimmed;
  return `[…]\n${trimmed.slice(-STOP_GATE_FEEDBACK_CAP)}`;
}

/**
 * Run the stop gate. Returns the outcome and the feedback message;
 * NEVER throws for a failing check (data, not error), only for an
 * unreadable record file or an unwritable state dir.
 */
export async function runStopGate(
  profile: ProjectProfile,
  projectRoot: string,
  opts: { env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<Result<StopGateOutcome>> {
  const env = opts.env ?? process.env;
  const planned = stopGateCommands(profile);
  if (planned.length === 0) {
    // Nothing configured: the gate has nothing to say. Not an error —
    // a profile without test/lint/typecheck commands is legitimate.
    return {
      ok: true,
      value: {
        verdict: 'skipped',
        changed: false,
        fingerprint: null,
        checks: [],
        progress: null,
        attempts: 0,
        feedback: '',
      },
    };
  }

  const fingerprint = await fingerprintTree(
    projectRoot,
    planned.map((p) => p.command),
    env,
  );
  const recordRes = await readStopGateRecord(projectRoot, env);
  if (!recordRes.ok) return recordRes;
  const previous = recordRes.value;

  // Skip-if-unchanged: same tree, same commands, and the previous
  // attempt already recorded the outcome → the gate has nothing new to
  // say. The record still counts the attempt so 'stuck' can escalate.
  const fingerprintUnchanged =
    fingerprint !== null && previous !== null && previous.fingerprint === fingerprint;

  const runner = new ProcessVerificationRunner();
  const checks: StopGateCheckResult[] = [];
  for (const plan of planned) {
    const res = await runner.runCommand(plan.command, {
      cwd: projectRoot,
      ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const value: ProcessResult = res.value;
    checks.push({
      category: plan.category,
      command: plan.command,
      exitCode: value.exitCode,
      output: value.output,
      passed: value.exitCode === 0 && value.classification === null,
      digest: sha256(capOutput(value.output)),
    });
  }

  const passed = checks.every((c) => c.passed);
  const outputDigest = sha256(checks.map((c) => c.digest).join('\u0001'));
  const attempts = fingerprintUnchanged ? (previous?.attempts ?? 0) + 1 : 1;

  let progress: StopGateProgress | null = null;
  if (fingerprintUnchanged && previous !== null) {
    if (passed && previous.passed) {
      // Same tree, both passed: nothing changed, nothing to say.
      const outcome: StopGateOutcome = {
        verdict: 'skipped',
        changed: false,
        fingerprint,
        checks,
        progress: null,
        attempts,
        feedback: '',
      };
      const record: StopGateRecord = {
        schemaVersion: 1,
        fingerprint,
        outputDigest,
        at: new Date().toISOString(),
        attempts,
        passed,
      };
      await writeStopGateRecord(projectRoot, record, env);
      return { ok: true, value: outcome };
    }
    if (!passed && !previous.passed) {
      progress = outputDigest === previous.outputDigest ? 'stuck' : 'progress';
    } else if (!passed && previous.passed) {
      progress = 'regressed';
    } else {
      progress = 'progress'; // passed after failures: recovery is progress
    }
  } else if (!fingerprintUnchanged && previous !== null && !passed && previous.passed) {
    // Different tree that fails after a pass: also a regression to name.
    progress = 'regressed';
  } else if (previous === null && !passed) {
    progress = 'first';
  }

  const verdict: 'passed' | 'failed' = passed ? 'passed' : 'failed';
  const outcome: StopGateOutcome = {
    verdict,
    changed: fingerprintUnchanged ? false : true,
    fingerprint,
    checks,
    progress,
    attempts,
    feedback: '',
  };
  const feedback = formatStopGateFeedback(outcome);

  const record: StopGateRecord = {
    schemaVersion: 1,
    fingerprint,
    outputDigest,
    at: new Date().toISOString(),
    attempts,
    passed,
  };
  const writeRes = await writeStopGateRecord(projectRoot, record, env).then(
    () => ({ ok: true as const }),
    (cause: unknown) => ({ ok: false as const, cause }),
  );
  if (!writeRes.ok) {
    return {
      ok: false,
      error: Errors.internal('cannot record the stop-gate attempt', {
        file: stopGateRecordPath(projectRoot, env),
      }, writeRes.cause),
    };
  }
  return { ok: true, value: { ...outcome, feedback } };
}
