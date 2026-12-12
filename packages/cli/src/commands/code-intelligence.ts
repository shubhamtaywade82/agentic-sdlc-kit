// packages/cli/src/commands/code-intelligence.ts
//
// `kit codeintel setup` and `kit codeintel doctor`: connect a repository to the code-intelligence
// provider contributed by a stack pack (ADR-0045). Everything the command does is driven by pack
// data — the provider and server ids, the recommended profile policy, the health call — so this
// file names no technology: a second stack ships a pack manifest, and this command serves it
// unchanged. The server is installed once per user (`kit mcp install <serverId>`), so setup writes
// only the project's selection of the provider. Doctor ends with a real call through the broker,
// so it proves the chain works instead of inferring it from configuration.
//
// Successor of the stack-specific command this file replaced (removed in the same commit):
// auto-detection replaces the command's technology prefix; the stack pack that detects the
// repository names the provider, so the command no longer does.

import { constants as fsConstants, promises as fs } from 'node:fs';
import path from 'node:path';
import type { CodeIntelligenceConfig, StackPackManifest } from '@agentic-sdlc-kit/contracts';
import type { LoadedPack } from '@agentic-sdlc-kit/core';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import {
  livePacks,
  loadShippedPacks,
  describeDiagnostics,
  type ShippedPackLoad,
} from '../application/first-party-packs.js';
import { callExternalTool, loadEffectiveServerConfig } from '../application/external-mcp/index.js';
import { CATALOG } from '../application/external-mcp/catalog.js';
import { initCommand } from './init.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const PROFILE_PATH = path.join('.ai-kit', 'project.yml');

/** The contribution a manifest declares, with defaults applied by the manifest schema. */
type Contribution = NonNullable<StackPackManifest['codeIntelligence']>;

/** A pack that declares a code-intelligence contribution. */
export interface ContributingPack {
  readonly pack: LoadedPack;
  readonly contribution: Contribution;
}

const USAGE = [
  'Usage: kit codeintel setup   select the code-intelligence provider a detected stack pack contributes',
  '                         creates .ai-kit/project.yml with kit init when it is missing; --no-init refuses instead',
  '                         --pack <id> chooses the pack explicitly when several are detected',
  '       kit codeintel doctor  check the whole chain, ending with a real health call',
  '       kit codeintel list    show the packs that contribute a provider, and which are detected here',
  '',
  'Setup needs the server installed first: the contribution names its server id (kit codeintel list shows it).',
  '',
].join('\n');

interface Refusal {
  readonly message: string;
}

function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`${message}\n`);
  return { exitCode: 1 };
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

async function writeAtomic(file: string, text: string): Promise<void> {
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, text);
  await fs.rename(temp, file);
}

/** Every loaded pack that declares a contribution, in load order. */
export function contributingPacks(load: ShippedPackLoad): readonly ContributingPack[] {
  return load.packs
    .filter((p) => p.manifest.codeIntelligence !== undefined)
    .map((pack) => ({ pack, contribution: pack.manifest.codeIntelligence as Contribution }));
}

/**
 * Which contribution to install. Auto-detection is the default: the packs whose detection evidence
 * holds in this repository. Two live contributions are a refusal listing both — this command never
 * silently picks a stack — and `--pack <id>` resolves the tie or ignores detection deliberately.
 */
async function selectContribution(
  ctx: CommandContext,
  load: ShippedPackLoad,
): Promise<ContributingPack | Refusal> {
  const contributors = contributingPacks(load);
  if (contributors.length === 0) {
    return {
      message:
        'kit codeintel: no shipped pack contributes a code-intelligence provider; nothing to set up',
    };
  }
  const explicit = packFlag(ctx.argv);
  if (explicit !== undefined) {
    const chosen = contributors.find((c) => c.pack.manifest.id === explicit);
    if (chosen === undefined) {
      const known = contributors.map((c) => c.pack.manifest.id).join(', ');
      return { message: `kit codeintel: no contributing pack with id '${explicit}' (known: ${known})` };
    }
    return chosen;
  }
  const liveIds = new Set(livePacks(load).map((p) => p.manifest.id));
  const detected = contributors.filter((c) => liveIds.has(c.pack.manifest.id));
  if (detected.length === 1) {
    const only = detected[0];
    if (only !== undefined) return only;
  }
  if (detected.length > 1) {
    const names = detected.map((c) => c.pack.manifest.id).join(', ');
    return {
      message: `kit codeintel: several detected packs contribute a provider (${names}); choose one with --pack <id>`,
    };
  }
  const any = contributors.map((c) => c.pack.manifest.id).join(', ');
  return {
    message: `kit codeintel: no shipped pack detects this repository. Known contributing packs: ${any}. Use --pack <id> to force one.`,
  };
}

function packFlag(argv: readonly string[]): string | undefined {
  const i = argv.indexOf('--pack');
  if (i !== -1) {
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('-')) return next;
  }
  const eq = argv.find((a) => a.startsWith('--pack='));
  return eq ? eq.slice('--pack='.length) : undefined;
}

/** The selection setup writes, from the contribution's declared client contract. */
function selectionOf(contribution: Contribution): CodeIntelligenceConfig {
  return {
    provider: contribution.provider,
    serverId: contribution.serverId,
    failOpen: contribution.failOpen,
    requireFreshRevision: contribution.requireFreshRevision,
  };
}

function selectionYaml(contribution: Contribution): string {
  const sel = selectionOf(contribution);
  return `codeIntelligence:
  provider: ${sel.provider}
  serverId: ${sel.serverId}
  failOpen: ${sel.failOpen}
  requireFreshRevision: ${sel.requireFreshRevision}
`;
}

/**
 * A section that already selects this provider is kept as it is, including failOpen and requireFreshRevision. `kit init`
 * writes its own defaults for those, and the user's choice must not be replaced by setup's.
 */
function selectsThisProvider(current: CodeIntelligenceConfig, contribution: Contribution): boolean {
  return (
    current.provider === contribution.provider && current.serverId === contribution.serverId
  );
}

/** Adds the selection to project.yml. The file is re-validated before the write; a section is never overwritten. */
async function selectProvider(
  ctx: CommandContext,
  file: string,
  contribution: Contribution,
): Promise<CommandResult> {
  let yaml: string;
  try {
    yaml = await fs.readFile(file, 'utf8');
  } catch {
    return fail(ctx, "kit codeintel setup: no .ai-kit/project.yml. Run 'kit init' first.");
  }
  const profile = parseProfileFromYaml(yaml);
  if (!profile.ok)
    return fail(ctx, `kit codeintel setup: .ai-kit/project.yml is invalid: ${profile.error.message}`);
  const current = profile.value.codeIntelligence;
  if (current !== undefined) {
    if (selectsThisProvider(current, contribution)) {
      ctx.stdout(
        `code intelligence is already configured for this project (failOpen: ${current.failOpen}, requireFreshRevision: ${current.requireFreshRevision}); setup keeps these settings\n`,
      );
      return { exitCode: 0 };
    }
    return fail(
      ctx,
      `kit codeintel setup: codeIntelligence is already set to ${JSON.stringify(current)}. Setup never overwrites a section; edit .ai-kit/project.yml by hand.`,
    );
  }
  const next = `${yaml.endsWith('\n') ? yaml : `${yaml}\n`}${selectionYaml(contribution)}`;
  if (!parseProfileFromYaml(next).ok)
    return fail(
      ctx,
      'kit codeintel setup: the resulting project.yml would be invalid; nothing was written',
    );
  await writeAtomic(file, next);
  ctx.stdout('configured code intelligence in .ai-kit/project.yml\n  next: kit codeintel doctor\n');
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
    return "kit codeintel setup: no .ai-kit/project.yml. Run 'kit init' first.";
  const init = await initCommand.run({
    argv: [root],
    cwd: root,
    stdout: ctx.stdout,
    stderr: ctx.stderr,
  });
  return init.exitCode === 0
    ? undefined
    : `kit codeintel setup: 'kit init' did not complete (exit ${init.exitCode})`;
}

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

/**
 * The read-only tools the built-in server definition grants, so a stale registry entry shows up as
 * missing names in the grants check, not later as a refused tool call. A server without a built-in
 * definition cannot be verified this way; the check then reports what the entry grants instead of
 * claiming a verification it cannot make.
 */
function expectedTools(serverId: string): readonly string[] | undefined {
  const builtin = CATALOG[serverId];
  return builtin
    ? builtin.tools.filter((t) => t.capability === 'repository.read').map((t) => t.name)
    : undefined;
}

function grantCheck(
  serverId: string,
  granted: readonly string[],
  expected: readonly string[] | undefined,
): Check {
  if (expected === undefined) {
    return {
      name: 'grants',
      ok: true,
      detail: `${granted.length} tools granted (no built-in definition for '${serverId}'; names not verified)`,
    };
  }
  const missing = expected.filter((t) => !granted.includes(t));
  if (missing.length === 0) {
    return { name: 'grants', ok: true, detail: `${expected.length} read-only tools granted` };
  }
  return {
    name: 'grants',
    ok: false,
    detail: `not granted: ${missing.join(', ')}. Repair: kit mcp install ${serverId} --force`,
  };
}

/**
 * Judges the provider's answer to the health call. The contract version is checked before the
 * payload is read, so a schema the kit was not tested against fails here rather than being
 * misread. Every constant the judgement needs — the version, the reachable status, the display
 * label — comes from the pack's declared health contract, so a second provider is judged by its
 * own pack's numbers, not a hardcoded provider's.
 */
export function healthFromEnvelope(
  text: string,
  health: {
    readonly tool: string;
    readonly schemaVersion: string;
    readonly okStatus: string;
    readonly label: string;
  },
): Check {
  let envelope: HealthEnvelope;
  try {
    envelope = JSON.parse(text) as HealthEnvelope;
  } catch {
    return {
      name: health.tool,
      ok: false,
      detail: 'the provider answered something other than its JSON envelope',
    };
  }
  if (envelope.schemaVersion !== health.schemaVersion) {
    return {
      name: health.tool,
      ok: false,
      detail: `the provider answered contract ${envelope.schemaVersion ?? 'none'}; this kit was tested against ${health.schemaVersion}`,
    };
  }
  const provider = envelope.data?.provider;
  if (provider?.status === health.okStatus) {
    const version = provider.version ?? 'version unknown';
    return { name: health.tool, ok: true, detail: `${health.label} reachable (${version})` };
  }
  return {
    name: health.tool,
    ok: false,
    detail: `${health.label} not reachable: ${provider?.error ?? 'unknown error'}`,
  };
}

interface HealthEnvelope {
  readonly schemaVersion?: string;
  readonly data?: { readonly provider?: { status?: string; version?: string; error?: string } };
}

async function healthCheck(root: string, chosen: ContributingPack): Promise<Check | undefined> {
  const health = chosen.contribution.health;
  if (health === undefined) return undefined;
  const outcome = await callExternalTool(root, {
    serverId: chosen.contribution.serverId,
    tool: health.tool,
    args: {},
  });
  if (outcome.status !== 'success' || outcome.value === undefined) {
    return {
      name: health.tool,
      ok: false,
      detail: `call ${outcome.status}${outcome.reason ? ` (${outcome.reason})` : ''}`,
    };
  }
  return healthFromEnvelope(
    outcome.value.content.map((b) => b.text).join('\n'),
    health,
  );
}

async function doctorChecks(root: string, chosen: ContributingPack): Promise<Check[]> {
  const { pack, contribution } = chosen;
  const checks: Check[] = [];
  // The pack itself: its detection evidence holds here. Re-running the evidence is what makes
  // this a check instead of an assumption the selection already proved once.
  const live = (await loadShippedPacks(root)).resolved.detected.some(
    (d: { packId: string }) => d.packId === pack.manifest.id,
  );
  checks.push({
    name: 'pack',
    ok: live,
    detail: live ? `${pack.manifest.id} detects this repository` : `pack '${pack.manifest.id}' does not detect this repository`,
  });
  const profile = await fs
    .readFile(path.join(root, PROFILE_PATH), 'utf8')
    .then(parseProfileFromYaml, () => undefined);
  const selected = Boolean(
    profile?.ok && profile.value.codeIntelligence?.provider === contribution.provider,
  );
  checks.push({
    name: 'project',
    ok: Boolean(selected),
    detail: selected
      ? `codeIntelligence selects ${contribution.provider}`
      : "run 'kit codeintel setup'",
  });
  const effective = await loadEffectiveServerConfig(root);
  const server = effective.ok
    ? effective.config.servers.find((s) => s.id === contribution.serverId)
    : undefined;
  const registered = server !== undefined && server.enabled;
  checks.push({
    name: 'registry',
    ok: registered,
    detail: registered
      ? `${contribution.serverId} (${effective.ok ? effective.origins[contribution.serverId] : ''})`
      : `run 'kit mcp install ${contribution.serverId}'`,
  });
  if (server !== undefined && registered)
    checks.push(grantCheck(contribution.serverId, server.tools.map((t) => t.name), expectedTools(contribution.serverId)));
  const executable = server ? await onPath(server.command) : undefined;
  checks.push({
    name: 'executable',
    ok: executable !== undefined,
    detail: executable ?? `${server?.command ?? contribution.serverId} is not on PATH; see the install guide`,
  });
  if (registered && executable !== undefined) checks.push((await healthCheck(root, chosen)) as Check);
  return checks.filter((c): c is Check => c !== undefined);
}

async function doctor(ctx: CommandContext, load: ShippedPackLoad): Promise<CommandResult> {
  const chosen = await selectContribution(ctx, load);
  if ('message' in chosen) return fail(ctx, chosen.message);
  const checks = await doctorChecks(path.resolve(ctx.cwd), chosen);
  for (const c of checks) ctx.stdout(`[${c.ok ? 'ok' : 'FAIL'}] ${c.name}: ${c.detail}\n`);
  return { exitCode: checks.every((c) => c.ok) ? 0 : 1 };
}

/** `kit codeintel list`: every contribution, with which are detected here. */
async function list(ctx: CommandContext, load: ShippedPackLoad): Promise<CommandResult> {
  const liveIds = new Set(livePacks(load).map((p) => p.manifest.id));
  const contributors = contributingPacks(load);
  if (contributors.length === 0) {
    ctx.stdout('no shipped pack contributes a code-intelligence provider\n');
    return { exitCode: 0 };
  }
  for (const { pack, contribution } of contributors) {
    const detected = liveIds.has(pack.manifest.id) ? 'detected here' : 'not detected here';
    ctx.stdout(
      `${pack.manifest.id}: provider ${contribution.provider}, server ${contribution.serverId} — ${detected}\n`,
    );
  }
  if (load.diagnostics.length > 0) {
    ctx.stderr(`${describeDiagnostics(load.diagnostics)}\n`);
    return { exitCode: 1 };
  }
  return { exitCode: 0 };
}

async function setup(ctx: CommandContext, load: ShippedPackLoad): Promise<CommandResult> {
  if (load.diagnostics.length > 0) return fail(ctx, describeDiagnostics(load.diagnostics));
  const chosen = await selectContribution(ctx, load);
  if ('message' in chosen) return fail(ctx, chosen.message);
  const root = path.resolve(ctx.cwd);
  const effective = await loadEffectiveServerConfig(root);
  if (!effective.ok) return fail(ctx, `kit codeintel setup: ${effective.error}`);
  if (!effective.config.servers.some((s) => s.id === chosen.contribution.serverId && s.enabled)) {
    return fail(
      ctx,
      `kit codeintel setup: '${chosen.contribution.serverId}' is not installed. Run: kit mcp install ${chosen.contribution.serverId}`,
    );
  }
  const profile = await ensureProfile(ctx, root);
  if (profile !== undefined) return fail(ctx, profile);
  return selectProvider(ctx, path.join(root, PROFILE_PATH), chosen.contribution);
}

export const codeIntelCommand: Command = {
  name: 'codeintel',
  summary: 'Connect a repository to the code-intelligence provider a stack pack contributes (kit codeintel setup | doctor | list).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || ctx.argv.length === 0) {
      ctx.stdout(USAGE);
      return { exitCode: ctx.argv.length === 0 ? 2 : 0 };
    }
    if (ctx.argv[0] === 'list') {
      const load = await loadShippedPacks(path.resolve(ctx.cwd));
      return list(ctx, load);
    }
    const load = await loadShippedPacks(path.resolve(ctx.cwd));
    if (ctx.argv[0] === 'setup') return setup(ctx, load);
    if (ctx.argv[0] === 'doctor') return doctor(ctx, load);
    ctx.stderr(`kit codeintel: unknown subcommand '${ctx.argv[0]}'\n${USAGE}`);
    return { exitCode: 2 };
  },
};
