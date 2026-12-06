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
import type { Command, CommandContext, CommandResult } from './types.js';

const SERVER_ID = 'rails-flow-explorer';
const PROFILE_PATH = path.join('.ai-kit', 'project.yml');
const SELECTION: CodeIntelligenceConfig = {
  provider: 'rails-flow-explorer',
  serverId: SERVER_ID,
  failOpen: false,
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
  '       kit rails doctor   check the whole chain, ending with a real rfe_health call',
  '',
  `Setup needs the server installed first: kit mcp install ${SERVER_ID}`,
  '',
].join('\n');

function sameSelection(current: CodeIntelligenceConfig): boolean {
  return (Object.keys(SELECTION) as Array<keyof CodeIntelligenceConfig>).every(
    (k) => current[k] === SELECTION[k],
  );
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
    if (sameSelection(current)) {
      ctx.stdout('code intelligence is already configured for this project\n');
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

async function setup(ctx: CommandContext): Promise<CommandResult> {
  const root = path.resolve(ctx.cwd);
  const blocker = await setupBlocker(root);
  if (blocker !== undefined) return fail(ctx, blocker);
  return selectProvider(ctx, path.join(root, PROFILE_PATH));
}

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

async function healthCheck(root: string): Promise<Check> {
  const outcome = await callExternalTool(root, { serverId: SERVER_ID, tool: 'rfe_health', args: {} });
  if (outcome.status !== 'success' || outcome.value === undefined) {
    return { name: 'rfe_health', ok: false, detail: `call ${outcome.status}${outcome.reason ? ` (${outcome.reason})` : ''}` };
  }
  // The answer is RFE's versioned envelope; the health payload is its data.
  const envelope = JSON.parse(outcome.value.content.map((b) => b.text).join('\n')) as {
    data: { provider: { status: string; version?: string; error?: string } };
  };
  const provider = envelope.data.provider;
  return provider.status === 'reachable'
    ? { name: 'rfe_health', ok: true, detail: `rails-ai-context reachable (${provider.version ?? 'version unknown'})` }
    : { name: 'rfe_health', ok: false, detail: `rails-ai-context not reachable: ${provider.error ?? 'unknown error'}` };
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
