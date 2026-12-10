// packages/cli/src/commands/doctor.ts
//
// `kit doctor`. Checks the kit's toolchain and configuration health:
//   - Node version meets the minimum.
//   - pnpm is available.
//   - git is available.
//   - Project profile (.ai-kit/project.yml) status.
//   - State root: where machinery state lives, and which setting chose it.
//   - Hygiene: machinery state that git would see. Reported, and it never fails the doctor.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  decideExecution,
  parseExecutionProfile,
  parseProfileFromYaml,
  resolveStateRoot,
  runtimeProbeArgv,
  type RuntimeProbe,
} from '@agentic-sdlc-kit/core';
import type { ExecutionProfile } from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../application/version.js';
import { checkHygiene } from './doctor-hygiene.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const MIN_NODE_MAJOR = 20;

export const doctorCommand: Command = {
  name: 'doctor',
  summary: 'Check the kit toolchain and configuration health.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(
        [
          'kit doctor — Check the kit toolchain and configuration health.',
          '',
          'USAGE:',
          '  kit doctor',
          '',
          'Takes no flags. Verifies the Node and package-manager versions, the declared',
          'execution profile, and host wiring; exits 1 with [FAIL] lines when unhealthy.',
        ].join('\n'),
      );
      return { exitCode: 0 };
    }
    const lines: string[] = [];
    let healthy = true;

    lines.push(`kit ${VERSION}`);
    lines.push('');

    const nodeVersion = process.versions.node;
    const nodeMajor = Number.parseInt(nodeVersion.split('.')[0] ?? '0', 10);
    const nodeOk = nodeMajor >= MIN_NODE_MAJOR;
    if (!nodeOk) healthy = false;
    lines.push(
      `  node           ${nodeVersion}  ${nodeOk ? '[ok]' : `[FAIL: needs >= ${MIN_NODE_MAJOR}]`}`,
    );

    const pnpmPath = await findExecutable('pnpm');
    const pnpmOk = pnpmPath !== null;
    if (!pnpmOk) healthy = false;
    lines.push(`  pnpm           ${pnpmOk ? 'found' : 'MISSING'}  ${pnpmOk ? '[ok]' : '[FAIL]'}`);

    const gitPath = await findExecutable('git');
    const gitOk = gitPath !== null;
    if (!gitOk) healthy = false;
    lines.push(`  git            ${gitOk ? 'found' : 'MISSING'}  ${gitOk ? '[ok]' : '[FAIL]'}`);

    // Workspace packages — declared, not built
    lines.push(
      `  workspace      contracts, core, cli, testing, claude-code-adapter, mod-sdk  [declared]`,
    );

    const profile = await checkProfile(ctx.cwd);
    if (profile.status === 'FAIL') healthy = false;
    lines.push(`  profile        ${profile.msg}  [${profile.status}]`);

    // An invalid global config or relative KIT_STATE_DIR makes every write fail closed, so it fails the doctor.
    const stateRoot = checkStateRoot(ctx.cwd);
    if (stateRoot.failed) healthy = false;
    lines.push(`  state root     ${stateRoot.msg}  [${stateRoot.status}]`);

    // Reports only. Machinery visible to git is a decision for the user, so it does not fail the doctor.
    const hygiene = await checkHygiene(ctx.cwd);
    lines.push(`  hygiene        ${hygiene.msg}  [${hygiene.status}]`);

    // Execution isolation (roadmap Phase 8). Only a declared profile is checked: a project without
    // one is unaffected. A profile that requires isolation and cannot get it fails the doctor.
    const execution = await checkExecution(ctx.cwd);
    if (execution.failed) healthy = false;
    lines.push(`  isolation      ${execution.msg}  [${execution.status}]`);

    lines.push('');
    lines.push(healthy ? 'Status: healthy' : 'Status: issues found');
    ctx.stdout(lines.join('\n') + '\n');
    return { exitCode: healthy ? 0 : 2 };
  },
};

/** The resolved state root and its source (env, global-config or default), or why it cannot resolve. */
function checkStateRoot(cwd: string): { msg: string; status: 'ok' | 'FAIL'; failed: boolean } {
  try {
    const { root, source } = resolveStateRoot(cwd);
    return { msg: `${root} (source: ${source})`, status: 'ok', failed: false };
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return { msg: `unresolved: ${reason}`, status: 'FAIL', failed: true };
  }
}

async function checkExecution(
  cwd: string,
): Promise<{ msg: string; status: 'ok' | 'info' | 'FAIL'; failed: boolean }> {
  let text: string;
  try {
    text = await fs.readFile(path.join(cwd, '.ai-kit', 'execution.yml'), 'utf8');
  } catch {
    return { msg: 'no execution profile declared (host execution)', status: 'info', failed: false };
  }
  const parsed = parseExecutionProfile(text);
  if (!parsed.ok)
    return { msg: `execution profile invalid: ${parsed.error}`, status: 'FAIL', failed: true };
  const probe = await probeRuntime(parsed.value);
  const decision = decideExecution(parsed.value, probe);
  if (!decision.ok) return { msg: decision.reason, status: 'FAIL', failed: true };
  return { msg: decision.reason, status: 'ok', failed: false };
}

async function probeRuntime(profile: ExecutionProfile): Promise<RuntimeProbe | null> {
  if (profile.kind !== 'container') return null;
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const argv = runtimeProbeArgv(profile.container.runtime);
  try {
    const { stdout } = await promisify(execFile)(argv[0] as string, argv.slice(1), {
      timeout: 15_000,
    });
    return {
      reachable: stdout.trim().length > 0,
      detail: `daemon ${stdout.trim() || 'returned no version'}`,
    };
  } catch (cause) {
    return {
      reachable: false,
      detail:
        cause instanceof Error ? (cause.message.split('\n')[0] ?? 'probe failed') : 'probe failed',
    };
  }
}

async function findExecutable(name: string): Promise<string | null> {
  const { execFileSync } = await import('node:child_process');
  try {
    execFileSync(name, ['--version'], { stdio: 'ignore' });
    return name;
  } catch {
    return null;
  }
}

async function checkProfile(cwd: string): Promise<{ msg: string; status: 'ok' | 'info' | 'FAIL' }> {
  const configPath = path.join(cwd, '.ai-kit', 'project.yml');
  let yaml: string;
  try {
    yaml = await fs.readFile(configPath, 'utf8');
  } catch {
    return { msg: "no profile (run 'kit init')", status: 'info' };
  }
  const parsed = parseProfileFromYaml(yaml);
  if (!parsed.ok) {
    return { msg: `.ai-kit/project.yml invalid: ${parsed.error.message}`, status: 'FAIL' };
  }
  const kind = parsed.value.kind ?? 'generic';
  const release = parsed.value.release?.channel ?? 'none';
  return { msg: `.ai-kit/project.yml valid (kind=${kind}, release=${release})`, status: 'ok' };
}
