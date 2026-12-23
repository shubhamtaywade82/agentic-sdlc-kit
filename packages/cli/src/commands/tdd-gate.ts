// packages/cli/src/commands/tdd-gate.ts
//
// `kit tdd-gate status [--host-strictness <advisory|enforced|lockdown>] [--json]`.
//
// Host-facing, read-only status (schemaVersion 1, a frozen contract): the
// strictness resolved from trusted Kit config (with a tighten-only task and
// repo layer) and whether a Kit-governed run is active. It writes nothing
// anywhere and ALWAYS prints exactly one JSON object on stdout, errors too,
// so a host never has to guess from stderr or exit code alone.

import os from 'node:os';
import path from 'node:path';
import { governedRunActive, governedRuns, readGlobalConfig } from '@agentic-sdlc-kit/core';
import {
  STRICTNESS_MODES,
  resolveStrictness,
  type IgnoredStrictnessRequest,
  type StrictnessMode,
  type StrictnessSource,
} from '@agentic-sdlc-kit/contracts';
import { projectStrictness } from '../application/work/route-request.js';
import type { Command, CommandContext, CommandResult } from './types.js';

/** Frozen contract version for hosts parsing `kit tdd-gate status` output. */
export const TDD_GATE_STATUS_SCHEMA_VERSION = 1 as const;

const USAGE = [
  'kit tdd-gate — Host-facing TDD gate status (read-only).',
  '',
  'USAGE:',
  '  kit tdd-gate status [--host-strictness <advisory|enforced|lockdown>] [--json]',
  '',
  'Prints one JSON object on stdout (schemaVersion 1, frozen): the resolved',
  'strictness (trusted Kit config; the task and project profile may only',
  'tighten it), governedRunActive (fails closed on unreadable run state),',
  'activeRuns and unreadableRuns. Writes nothing anywhere.',
].join('\n');

export interface TddGateStatusReport {
  readonly schemaVersion: typeof TDD_GATE_STATUS_SCHEMA_VERSION;
  readonly projectRoot: string;
  readonly strictness: {
    readonly mode: StrictnessMode;
    readonly source: StrictnessSource;
    readonly ignored: readonly IgnoredStrictnessRequest[];
  };
  readonly governedRunActive: boolean;
  readonly activeRuns: readonly string[];
  readonly unreadableRuns: readonly string[];
}

type ParsedArgs =
  | { readonly ok: true; readonly hostStrictness?: StrictnessMode }
  | { readonly ok: false; readonly message: string };

function validateHostStrictness(raw: string): ParsedArgs {
  if (!(STRICTNESS_MODES as readonly string[]).includes(raw)) {
    return {
      ok: false,
      message: `invalid --host-strictness '${raw}'; expected ${STRICTNESS_MODES.join(', ')}`,
    };
  }
  return { ok: true, hostStrictness: raw as StrictnessMode };
}

function parseArgs(argv: ReadonlyArray<string>): ParsedArgs {
  let subcommand: string | undefined;
  let hostStrictness: StrictnessMode | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--json') continue;
    if (arg !== '--host-strictness') {
      if (arg.startsWith('-')) return { ok: false, message: `unknown option '${arg}'` };
      if (subcommand !== undefined) return { ok: false, message: `unexpected argument '${arg}'` };
      subcommand = arg;
      continue;
    }
    const raw = argv[i + 1];
    if (raw === undefined || raw.startsWith('-')) {
      return { ok: false, message: '--host-strictness requires a value' };
    }
    const parsed = validateHostStrictness(raw);
    if (!parsed.ok) return parsed;
    hostStrictness = parsed.hostStrictness;
    i += 1;
  }
  if (subcommand === undefined)
    return { ok: false, message: "missing subcommand; expected 'status'" };
  if (subcommand !== 'status') return { ok: false, message: `unknown subcommand '${subcommand}'` };
  return { ok: true, hostStrictness };
}

export async function tddGateStatusReport(
  cwd: string,
  hostStrictness?: StrictnessMode,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
): Promise<TddGateStatusReport> {
  const projectRoot = path.resolve(cwd);
  const kit = readGlobalConfig(env, home).strictness;
  const repo = await projectStrictness(projectRoot);
  const resolved = resolveStrictness({ kit, task: hostStrictness, repo });
  const runs = await governedRuns(projectRoot);
  return {
    schemaVersion: TDD_GATE_STATUS_SCHEMA_VERSION,
    projectRoot,
    strictness: {
      mode: resolved.mode,
      source: resolved.source,
      ignored: [...resolved.ignored],
    },
    governedRunActive: governedRunActive(runs),
    activeRuns: runs.active,
    unreadableRuns: runs.unreadable,
  };
}

function emitJson(ctx: CommandContext, value: unknown): void {
  ctx.stdout(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(ctx: CommandContext, message: string): CommandResult {
  emitJson(ctx, {
    schemaVersion: TDD_GATE_STATUS_SCHEMA_VERSION,
    error: { message },
  });
  return { exitCode: 1, message };
}

export const tddGateCommand: Command = {
  name: 'tdd-gate',
  summary: 'Read-only TDD gate strictness and governed-run status for hosts.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const args = parseArgs(ctx.argv);
    if (!args.ok) return fail(ctx, args.message);
    try {
      const report = await tddGateStatusReport(ctx.cwd, args.hostStrictness);
      emitJson(ctx, report);
      return { exitCode: 0 };
    } catch (cause) {
      return fail(ctx, cause instanceof Error ? cause.message : String(cause));
    }
  },
};
