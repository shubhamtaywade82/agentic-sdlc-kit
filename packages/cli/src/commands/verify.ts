// packages/cli/src/commands/verify.ts
//
// `kit verify [path] [--dry-run] [--json] [--strength] [--isolated]`.
// Deterministic verification runner executing configured test, lint, and typecheck commands.
// `--strength` additionally runs the optional mutation-score stage (ADR-0022).
// `--isolated` routes every command through the container driver declared in
// .ai-kit/execution.yml (issue #49 / ADR-0034) and fails closed when isolation
// cannot be had.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  applyConstitution,
  decideExecution,
  evaluateConstitution,
  parseExecutionProfile,
  parseProfileYaml,
  ProcessVerificationRunner,
  appendLearningEvent,
  learningEventFromReport,
  probeContainerRuntime,
  recordLastVerify,
  runStrengthCheck,
  type IsolationRequest,
} from '@agentic-sdlc-kit/core';
import {
  DEFAULT_STRENGTH_SETTINGS,
  evaluateStrengthGate,
  type StrengthEvidence,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';
import { constitutionAdapters } from '../application/rule-adapters/index.js';
import { formatRuleResultLine, formatViolationLines } from './rules-format.js';
import { checkReportLines, writeFailureLogs } from './verify-output.js';

export const verifyCommand: Command = {
  name: 'verify',
  summary: 'Execute deterministic verification commands (tests, lint, typecheck, build).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const isJson = ctx.argv.includes('--json');
    const isDryRun = ctx.argv.includes('--dry-run');
    const withStrength = ctx.argv.includes('--strength');
    const isIsolated = ctx.argv.includes('--isolated');
    const targetArg = ctx.argv.find((a) => !a.startsWith('-'));
    const targetRoot = path.resolve(ctx.cwd, targetArg ?? '.');
    const profilePath = path.join(targetRoot, '.ai-kit', 'project.yml');

    let yamlContent: string;
    try {
      yamlContent = await fs.readFile(profilePath, 'utf8');
    } catch {
      const msg = await missingProfileMessage(targetArg, targetRoot, profilePath);
      ctx.stderr(`kit verify: ${msg}\n`);
      return { exitCode: 1, message: msg };
    }

    const profileRes = parseProfileYaml(yamlContent);
    if (!profileRes.ok) {
      // Surface the structured issues (e.g. zod paths) when present — a
      // bare "failed schema validation" with no reasons hides the cause.
      const issues = profileRes.error.details?.issues;
      let msg = profileRes.error.message;
      if (Array.isArray(issues) && issues.length > 0) {
        const rendered = issues
          .map((i) => {
            const issue = i as { path?: unknown; message?: unknown };
            const at = typeof issue.path === 'string' && issue.path ? ` at '${issue.path}'` : '';
            return `${at}: ${String(issue.message ?? 'invalid')}`.trim();
          })
          .join('; ');
        msg = `${msg} (${rendered})`;
      }
      ctx.stderr(`kit verify: ${msg}\n`);
      return { exitCode: 1, message: msg };
    }

    // --isolated (issue #49 / ADR-0034): fail closed BEFORE the runner starts.
    // Every early exit is a refusal, never a silent host run.
    let isolation;
    if (isIsolated) {
      const isoRes = await resolveIsolation(targetRoot);
      if (typeof isoRes === 'string') {
        ctx.stderr(`kit verify --isolated: ${isoRes}\n`);
        return { exitCode: 1, message: isoRes };
      }
      isolation = isoRes;
    }

    const runner = new ProcessVerificationRunner();
    const repRes = await runner.run(profileRes.value, {
      cwd: targetRoot,
      dryRun: isDryRun,
      ...(isolation ? { isolation } : {}),
    });
    if (!repRes.ok) {
      ctx.stderr(`kit verify: runner error: ${repRes.error.message}\n`);
      return { exitCode: 1, message: repRes.error.message };
    }

    // ADR-0023: the constitution is one more check, plus per-rule detail.
    // A project with no .ai-kit/constitution/rules is unaffected.
    const constitution = await evaluateConstitution({
      projectRoot: targetRoot,
      stacks: profileRes.value.stack,
      adapters: constitutionAdapters(),
    });
    const report = applyConstitution(repRes.value, constitution);
    // #403: a failed step's output is kept beyond this run, because the next run replaces last-verify.json.
    const failureLogs = await writeFailureLogs(targetRoot, report);
    // The last report is evidence for context and status tools. Failing to
    // record it is a warning: it must not change the verdict of this run.
    const recorded = await recordLastVerify(targetRoot, report);
    if (!recorded.ok) ctx.stderr(`kit verify: warning: ${recorded.error.message}\n`);
    // The same run, as a privacy-safe learning event (ADR-0025 / roadmap Phase 6). Non-fatal.
    const learned = await appendLearningEvent(
      targetRoot,
      learningEventFromReport(report, profileRes.value.stack, new Date()),
    );
    if (!learned.ok) ctx.stderr(`kit verify: warning: ${learned.error.message}\n`);

    // Optional strength stage (ADR-0022): `--strength` runs the mutation
    // tool under the profile's budget. Disabled-by-default stays honest —
    // the flag also honors an explicit profile `enabled: true` run.
    let strength: StrengthEvidence | undefined;
    let strengthBlocked = false;
    if (withStrength) {
      const settings = profileRes.value.verification?.strength ?? {
        ...DEFAULT_STRENGTH_SETTINGS,
        enabled: true, // explicit flag is the opt-in
      };
      const strengthRes = await runStrengthCheck({
        cwd: targetRoot,
        stack: profileRes.value.stack[0] ?? '',
        settings: { ...settings, enabled: true },
        scopeFiles: [],
      });
      if (!strengthRes.ok) {
        ctx.stderr(`kit verify --strength: ${strengthRes.error.message}\n`);
        return { exitCode: 1, message: strengthRes.error.message };
      }
      strength = strengthRes.value;
      strengthBlocked = evaluateStrengthGate(strength, settings.gateMode).block;
    }

    if (isJson) {
      const reportJson: Record<string, unknown> = { ...report };
      if (strength !== undefined) {
        reportJson['strength'] = strength;
      }
      ctx.stdout(JSON.stringify(reportJson, null, 2) + '\n');
    } else {
      ctx.stdout(formatReportSummary(report, failureLogs));
      if (strength !== undefined) ctx.stdout(formatStrengthSummary(strength));
    }

    const exitCode = report.status === 'passed' && !strengthBlocked ? 0 : 1;
    return { exitCode };
  },
};

function formatReportSummary(report: VerificationReport, logs: ReadonlyMap<number, string>): string {
  const lines: string[] = [
    `Verification Run: ${report.runId}`,
    `Status:           ${report.status.toUpperCase()}`,
    `Checks:`,
  ];
  for (const [index, c] of report.checks.entries()) {
    lines.push(...checkReportLines(c, logs.get(index)));
  }
  if (report.rules && report.rules.length > 0) {
    lines.push('Rules:');
    for (const r of report.rules) {
      lines.push(formatRuleResultLine(r));
      lines.push(...formatViolationLines(r));
    }
  }
  if (report.checks.length === 0) {
    // Zero checks usually means the profile's commands were not parsed.
    // Surface the likely cause instead of a bare BLOCKED.
    lines.push('  (none configured)');
    lines.push('');
    lines.push('  No verification commands were found. Check that');
    lines.push('  .ai-kit/project.yml has a commands section, e.g.:');
    lines.push('    commands:');
    lines.push('      test:');
    lines.push("        - ['node', '--test']");
  }
  return lines.join('\n') + '\n';
}

function formatStrengthSummary(strength: StrengthEvidence): string {
  const score = strength.score !== undefined ? `${strength.score}%` : 'n/a';
  const lines: string[] = [
    `Strength:          ${strength.status.toUpperCase()} (score ${score} vs threshold ${strength.threshold}%)`,
    `  tool=${strength.tool} scope=${strength.scope} mutants=${strength.mutantsKilled}/${strength.mutantsGenerated} killed`,
    `  budget=${strength.budgetMs}ms duration=${strength.durationMs}ms`,
    `  ${strength.summary}`,
    '',
  ];
  return lines.join('\n') + '\n';
}

/**
 * `kit verify run <id>` reads `run` as the project path. Name that mistake instead of asking for
 * `kit init` in a directory that does not exist.
 */
async function missingProfileMessage(
  targetArg: string | undefined,
  targetRoot: string,
  profilePath: string,
): Promise<string> {
  const isDirectory = await fs.stat(targetRoot).then(
    (stats) => stats.isDirectory(),
    () => false,
  );
  if (targetArg === undefined || isDirectory) {
    return `Profile not found at ${profilePath}. Run 'kit init' first.`;
  }
  return (
    `'${targetArg}' is not a directory. kit verify takes an optional project path, not a subcommand ` +
    'or a run id: run it inside the project (cd <project> && kit verify).'
  );
}

function formatHelp(): string {
  return [
    'Usage: kit verify [path] [--dry-run] [--json] [--strength] [--isolated]',
    '',
    'Execute deterministic verification checks configured in .ai-kit/project.yml.',
    'Commands run with shell: false and bounded timeouts.',
    '',
    'Options:',
    '  --dry-run   Mark checks as skipped without executing processes',
    '  --json      Output full machine-readable VerificationReport',
    '  --strength  Additionally run the mutation-score stage (ADR-0022);',
    '              budgeted by verification.strength.budgetMs; exit 1 when',
    '              gateMode enforce and below threshold',
    '  --isolated  Run every command inside the container declared by',
    '              .ai-kit/execution.yml (ADR-0034); fails closed when the',
    '              runtime is unreachable or the profile cannot be enforced',
    '  --help      Show this message',
    '',
  ].join('\n');
}

/**
 * Resolve --isolated into an IsolationRequest, or a refusal message (string).
 * Every branch of this function is a deliberate fail-closed decision.
 */
async function resolveIsolation(
  targetRoot: string,
): Promise<IsolationRequest | string> {
  const executionPath = path.join(targetRoot, '.ai-kit', 'execution.yml');
  let text: string;
  try {
    text = await fs.readFile(executionPath, 'utf8');
  } catch {
    return (
      `--isolated requires an execution profile at ${executionPath} declaring ` +
      'kind: container (host execution is the default; isolation is opt-in)'
    );
  }
  const parsed = parseExecutionProfile(text);
  if (!parsed.ok) return `execution profile invalid: ${parsed.error}`;
  if (parsed.value.kind !== 'container') {
    return 'the execution profile declares host execution; --isolated requires kind: container';
  }
  const probe = await probeContainerRuntime(parsed.value);
  const decision = decideExecution(parsed.value, probe);
  if (!decision.ok) return decision.reason;
  // The flag is an explicit demand for isolation: even an advisory profile
  // (requireIsolation: false) does not fall back to the host under --isolated.
  if (decision.mode !== 'container') {
    return (
      `the ${parsed.value.container.runtime} runtime is unavailable (${probe?.detail ?? 'not probed'}); ` +
      '--isolated demands a container, refusing to run on the host'
    );
  }
  return { profile: parsed.value, workspace: targetRoot, decision };
}
