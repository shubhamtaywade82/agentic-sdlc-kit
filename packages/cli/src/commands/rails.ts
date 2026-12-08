// packages/cli/src/commands/rails.ts
//
// `kit rails setup` and `kit rails doctor`: connect a Rails application to the code-intelligence
// provider. The server is installed once per user (`kit mcp install rails-flow-explorer`), so setup
// writes only the project's selection of the provider. Doctor ends with a real call through the
// broker, so it proves the chain works instead of inferring it from configuration.

import { constants as fsConstants, promises as fs } from 'node:fs';
import path from 'node:path';
import type { CodeIntelligenceConfig } from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import { callExternalTool, loadEffectiveServerConfig } from '../application/external-mcp/index.js';
import {
  RFE_READ_ONLY_TOOLS,
  RFE_TESTED_SCHEMA_VERSION,
} from '../application/code-intelligence/rfe-bridge.js';
import { initCommand } from './init.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const SERVER_ID = 'rails-flow-explorer';
const PROFILE_PATH = path.join('.ai-kit', 'project.yml');
// Matches the generator's Rails section: code intelligence is advisory context, not a verification gate, so an
// unreachable server degrades to a recorded note. Strict (false) is a documented opt-in.
const SELECTION: CodeIntelligenceConfig = {
  provider: 'rails-flow-explorer',
  serverId: SERVER_ID,
  failOpen: true,
  requireFreshRevision: true,
};
const SELECTION_YAML = `codeIntelligence:
  provider: ${SELECTION.provider}
  serverId: ${SELECTION.serverId}
  failOpen: ${SELECTION.failOpen}
  requireFreshRevision: ${SELECTION.requireFreshRevision}
`;

const USAGE = [
  "Usage: kit rails setup    select rails-flow-explorer as this project's code-intelligence provider",
  '                         creates .ai-kit/project.yml with kit init when it is missing; --no-init refuses instead',
  '       kit rails doctor   check the whole chain, ending with a real rfe_health call',
  '',
  `Setup needs the server installed first: kit mcp install ${SERVER_ID}`,
  '',
].join('\n');

/**
 * A section that already selects this provider is kept as it is, including failOpen and requireFreshRevision. `kit init`
 * writes its own defaults for those, and the user's choice must not be replaced by setup's.
 */
function selectsThisProvider(current: CodeIntelligenceConfig): boolean {
  return current.provider === SELECTION.provider && current.serverId === SELECTION.serverId;
}

async function isRailsRoot(root: string): Promise<boolean> {
  return fs.access(path.join(root, 'config', 'routes.rb')).then(
    () => true,
    () => false,
  );
}

async function onPath(command: string): Promise<string | undefined> {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, command);
    try {
      await fs.access(candidate, fsConstants.X_OK);
      return candidate;
    } catch {
      // Not in this directory; keep looking.
    }
  }
  return undefined;
}

function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`${message}\n`);
  return { exitCode: 1 };
}

async function writeAtomic(file: string, text: string): Promise<void> {
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, text);
  await fs.rename(temp, file);
}

/** Why setup cannot proceed, or undefined when the project and the registry are ready. */
async function setupBlocker(root: string): Promise<string | undefined> {
  if (!(await isRailsRoot(root)))
    return 'kit rails setup: not a Rails application (config/routes.rb is missing)';
  const effective = await loadEffectiveServerConfig(root);
  if (!effective.ok) return `kit rails setup: ${effective.error}`;
  if (!effective.config.servers.some((s) => s.id === SERVER_ID && s.enabled)) {
    return `kit rails setup: '${SERVER_ID}' is not installed. Run: kit mcp install ${SERVER_ID}`;
  }
  return undefined;
}

/** Adds the selection to project.yml. The file is re-validated before the write; a section is never overwritten. */
async function selectProvider(ctx: CommandContext, file: string): Promise<CommandResult> {
  let yaml: string;
  try {
    yaml = await fs.readFile(file, 'utf8');
  } catch {
    return fail(ctx, "kit rails setup: no .ai-kit/project.yml. Run 'kit init' first.");
  }
  const profile = parseProfileFromYaml(yaml);
  if (!profile.ok)
    return fail(ctx, `kit rails setup: .ai-kit/project.yml is invalid: ${profile.error.message}`);
  const current = profile.value.codeIntelligence;
  if (current !== undefined) {
    if (selectsThisProvider(current)) {
      ctx.stdout(
        `code intelligence is already configured for this project (failOpen: ${current.failOpen}, requireFreshRevision: ${current.requireFreshRevision}); setup keeps these settings\n`,
      );
      return { exitCode: 0 };
    }
    return fail(
      ctx,
      `kit rails setup: codeIntelligence is already set to ${JSON.stringify(current)}. Setup never overwrites a section; edit .ai-kit/project.yml by hand.`,
    );
  }
  const next = `${yaml.endsWith('\n') ? yaml : `${yaml}\n`}${SELECTION_YAML}`;
  if (!parseProfileFromYaml(next).ok)
    return fail(
      ctx,
      'kit rails setup: the resulting project.yml would be invalid; nothing was written',
    );
  await writeAtomic(file, next);
  ctx.stdout('configured code intelligence in .ai-kit/project.yml\n  next: kit rails doctor\n');
  return { exitCode: 0 };
}

/**
 * Creates .ai-kit/project.yml with `kit init` when it is missing. Init itself refuses an existing profile, and setup
 * calls it only when there is none, so no profile is ever overwritten. `--no-init` leaves the choice to the user.
 */
async function ensureProfile(ctx: CommandContext, root: string): Promise<string | undefined> {
  const exists = await fs.access(path.join(root, PROFILE_PATH)).then(
    () => true,
    () => false,
  );
  if (exists) return undefined;
  if (ctx.argv.includes('--no-init'))
    return "kit rails setup: no .ai-kit/project.yml. Run 'kit init' first.";
  const init = await initCommand.run({
    argv: [root],
    cwd: root,
    stdout: ctx.stdout,
    stderr: ctx.stderr,
  });
  return init.exitCode === 0
    ? undefined
    : `kit rails setup: 'kit init' did not complete (exit ${init.exitCode})`;
}

async function setup(ctx: CommandContext): Promise<CommandResult> {
  const root = path.resolve(ctx.cwd);
  const blocker = await setupBlocker(root);
  if (blocker !== undefined) return fail(ctx, blocker);
  const profile = await ensureProfile(ctx, root);
  if (profile !== undefined) return fail(ctx, profile);
  return selectProvider(ctx, path.join(root, PROFILE_PATH));
}

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

async function healthCheck(root: string): Promise<Check> {
  const outcome = await callExternalTool(root, {
    serverId: SERVER_ID,
    tool: 'rfe_health',
    args: {},
  });
  if (outcome.status !== 'success' || outcome.value === undefined) {
    return {
      name: 'rfe_health',
      ok: false,
      detail: `call ${outcome.status}${outcome.reason ? ` (${outcome.reason})` : ''}`,
    };
  }
  return healthFromEnvelope(outcome.value.content.map((b) => b.text).join('\n'));
}

interface HealthEnvelope {
  readonly schemaVersion?: string;
  readonly data?: { readonly provider?: { status?: string; version?: string; error?: string } };
}

/**
 * Judges RFE's answer to rfe_health. The contract version is checked before the payload is read, so a schema the
 * kit was not tested against fails here rather than being misread.
 */
export function healthFromEnvelope(text: string): Check {
  let envelope: HealthEnvelope;
  try {
    envelope = JSON.parse(text) as HealthEnvelope;
  } catch {
    return {
      name: 'rfe_health',
      ok: false,
      detail: 'RFE answered something other than its JSON envelope',
    };
  }
  if (envelope.schemaVersion !== RFE_TESTED_SCHEMA_VERSION) {
    return {
      name: 'rfe_health',
      ok: false,
      detail: `RFE answered contract ${envelope.schemaVersion ?? 'none'}; this kit was tested against ${RFE_TESTED_SCHEMA_VERSION}`,
    };
  }
  const provider = envelope.data?.provider;
  if (provider?.status === 'reachable') {
    const version = provider.version ?? 'version unknown';
    return { name: 'rfe_health', ok: true, detail: `rails-ai-context reachable (${version})` };
  }
  return {
    name: 'rfe_health',
    ok: false,
    detail: `rails-ai-context not reachable: ${provider?.error ?? 'unknown error'}`,
  };
}

/**
 * The read-only RFE tools the kit calls, granted in the registry entry. The list is the built-in definition's, so a
 * stale entry shows up here as missing names, not later as a refused tool call.
 */
function grantCheck(granted: readonly string[]): Check {
  const missing = RFE_READ_ONLY_TOOLS.filter((t) => !granted.includes(t));
  if (missing.length === 0) {
    return {
      name: 'grants',
      ok: true,
      detail: `${RFE_READ_ONLY_TOOLS.length} read-only RFE tools granted`,
    };
  }
  return {
    name: 'grants',
    ok: false,
    detail: `not granted: ${missing.join(', ')}. Repair: kit mcp install ${SERVER_ID} --force`,
  };
}

async function doctorChecks(root: string): Promise<Check[]> {
  const checks: Check[] = [];
  const rails = await isRailsRoot(root);
  checks.push({ name: 'rails', ok: rails, detail: rails ? root : 'config/routes.rb is missing' });
  const profile = await fs
    .readFile(path.join(root, PROFILE_PATH), 'utf8')
    .then(parseProfileFromYaml, () => undefined);
  const selected =
    profile?.ok && profile.value.codeIntelligence?.provider === 'rails-flow-explorer';
  checks.push({
    name: 'project',
    ok: Boolean(selected),
    detail: selected ? 'codeIntelligence selects rails-flow-explorer' : "run 'kit rails setup'",
  });
  const effective = await loadEffectiveServerConfig(root);
  const server = effective.ok
    ? effective.config.servers.find((s) => s.id === SERVER_ID)
    : undefined;
  const registered = server !== undefined && server.enabled;
  checks.push({
    name: 'registry',
    ok: registered,
    detail: registered
      ? `${SERVER_ID} (${effective.ok ? effective.origins[SERVER_ID] : ''})`
      : `run 'kit mcp install ${SERVER_ID}'`,
  });
  if (server !== undefined && registered) checks.push(grantCheck(server.tools.map((t) => t.name)));
  const executable = server ? await onPath(server.command) : undefined;
  checks.push({
    name: 'executable',
    ok: executable !== undefined,
    detail: executable ?? `${server?.command ?? 'rfe-mcp'} is not on PATH; see the install guide`,
  });
  if (registered && executable !== undefined) checks.push(await healthCheck(root));
  return checks;
}

async function doctor(ctx: CommandContext): Promise<CommandResult> {
  const checks = await doctorChecks(path.resolve(ctx.cwd));
  for (const c of checks) ctx.stdout(`[${c.ok ? 'ok' : 'FAIL'}] ${c.name}: ${c.detail}\n`);
  return { exitCode: checks.every((c) => c.ok) ? 0 : 1 };
}

export const railsCommand: Command = {
  name: 'rails',
  summary: 'Connect a Rails application to code intelligence (kit rails setup | doctor).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || ctx.argv.length === 0) {
      ctx.stdout(USAGE);
      return { exitCode: ctx.argv.length === 0 ? 2 : 0 };
    }
    if (ctx.argv[0] === 'setup') return setup(ctx);
    if (ctx.argv[0] === 'doctor') return doctor(ctx);
    ctx.stderr(`kit rails: unknown subcommand '${ctx.argv[0]}'\n${USAGE}`);
    return { exitCode: 2 };
  },
};
