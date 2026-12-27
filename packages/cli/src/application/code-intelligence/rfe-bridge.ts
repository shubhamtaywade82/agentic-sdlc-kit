// packages/cli/src/application/code-intelligence/rfe-bridge.ts
//
// Bridges the SDK-free flow-explorer provider (this directory) to the CLI's
// ADR-0029 external-mcp tool broker (`callExternalTool`), keeping MCP SDK imports
// strictly confined to packages/cli/src/application/external-mcp/.

import type {
  CodeIntelligenceToolCaller,
  ExternalMcpServer,
  ProjectProfile,
} from '@agentic-sdlc-kit/contracts';
import { ExternalMcpServerSchema } from '@agentic-sdlc-kit/contracts';
import { assertSafeIdSegment, loadSpecification, parseProfileYaml } from '@agentic-sdlc-kit/core';
// The Rails provider is stack-specific machinery: it lives in the CLI's
// provider layer (ARCH-11, ADR-0023 P3 direction), not in the generic core.
import { RailsFlowExplorerProvider } from './rails-flow-provider.js';
import { ProviderInputError } from './flow-provider/input-error.js';
import { collectImpactSnapshot, type StageIntelligenceOutcome } from './snapshot-store.js';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { callExternalTool, type RegistryLocation } from '../external-mcp/index.js';
import { RFE_SERVER } from '../external-mcp/catalog.js';

/**
 * The rfe_* tools granted under repository.read. rfe_refresh_graph is absent on purpose: it
 * rewrites the graph index, so a read grant would authorize a mutation. Through this broker,
 * RailsFlowExplorerProvider.refreshIndex therefore fails closed as not_granted. Grant the tool
 * under a mutating capability, on a deliberately configured server, to make it reachable.
 */
/**
 * The rfe_* tools granted under repository.read, taken from the catalog. rfe_refresh_graph is absent on
 * purpose: it rewrites the graph index, so it is granted under its own capability (code_index.refresh),
 * which the gateway refuses to the assistant.
 */
export const RFE_READ_ONLY_TOOLS: readonly string[] = RFE_SERVER.tools
  .filter((t) => t.capability === 'repository.read')
  .map((t) => t.name);

/**
 * The RFE envelope contract this kit was tested against (RFE's MCP_SCHEMA_VERSION). The doctor compares against it:
 * a different schema can change the payload shape the kit reads, so a mismatch fails closed rather than misreads.
 */
export const RFE_TESTED_SCHEMA_VERSION = '1.0';

/** The ExternalMcpServer entry for RFE, taken from the catalog so the preset and `kit mcp install` agree. */
export function defaultRfeMcpServerConfig(options?: {
  readonly serverId?: string;
  readonly command?: string;
  readonly args?: readonly string[];
}): ExternalMcpServer {
  return ExternalMcpServerSchema.parse({
    ...RFE_SERVER,
    id: options?.serverId ?? RFE_SERVER.id,
    command: options?.command ?? RFE_SERVER.command,
    args: [...(options?.args ?? RFE_SERVER.args)],
  });
}

/**
 * The provider answered and refused this call (for example, a secret file). That is an answer, not an
 * outage, so it is reported as such. The provider's own message is not kept: tool output is untrusted,
 * and the broker never records it.
 */
export class ProviderRefusedError extends Error {
  readonly tool: string;

  constructor(tool: string) {
    super(`External code-intelligence tool ${tool} refused the call`);
    this.name = 'ProviderRefusedError';
    this.tool = tool;
  }
}

/** rfe-mcp nests payloads under `data`; lift them, keeping provenance fields beside them. */
function unwrapRfeEnvelope(parsed: unknown): unknown {
  if (typeof parsed !== 'object' || parsed === null) return parsed;
  const record = parsed as Record<string, unknown>;
  if (!('schemaVersion' in record) || typeof record.data !== 'object' || record.data === null) {
    return parsed;
  }
  const data = record.data as Record<string, unknown>;
  const lifted: Record<string, unknown> = {
    ...data,
    repository: record.repository,
    revision: record.revision,
  };
  // The envelope keeps these beside the data; the provider reads them from the payload. Without `truncated`
  // a list the provider cut would read as a whole one.
  for (const key of ['evidence', 'unverifiedNotes', 'truncated'] as const) {
    if (!(key in data) && key in record) lifted[key] = record[key];
  }
  if (!('notes' in data) && Array.isArray(record.unverifiedNotes))
    lifted.notes = record.unverifiedNotes;
  return lifted;
}

/**
 * Parses a tool's text payload. The failure names the tool but carries only the text's length,
 * not a snippet: the text is repository content (rfe_get_source returns source), and this message
 * is recorded as the degraded reason of a run.
 */
function parseToolJson(tool: string, content: ReadonlyArray<{ readonly text: string }>): unknown {
  const rawText = content.map((block) => block.text).join('\n');
  if (rawText.trim() === '') {
    throw new Error(`External code-intelligence tool ${tool} returned no JSON text`);
  }
  try {
    return JSON.parse(rawText);
  } catch {
    throw new Error(
      `External code-intelligence tool ${tool} returned text that is not JSON (${rawText.length} chars)`,
    );
  }
}

/** Wrap the ADR-0029 external MCP broker as a typed JSON CodeIntelligenceToolCaller. */
export function createExternalMcpCodeIntelligenceCaller(
  projectRoot: string,
  serverId: string,
  workflowId?: string,
  registry?: RegistryLocation,
): CodeIntelligenceToolCaller {
  return {
    async call<T = unknown>(tool: string, args: Record<string, unknown>): Promise<T> {
      const request = { serverId, tool, args, ...(workflowId ? { workflowId } : {}) };
      // Without a registry override the broker is called exactly as before, with two arguments.
      const outcome = registry
        ? await callExternalTool(projectRoot, request, { registry })
        : await callExternalTool(projectRoot, request);
      if (outcome.status !== 'success' || !outcome.value) {
        const reason = outcome.reason ?? outcome.status;
        if (outcome.reason === 'tool_error') throw new ProviderRefusedError(tool);
        const message = `External code-intelligence tool ${tool} failed: ${reason}`;
        throw reason === 'input_invalid' ? new ProviderInputError(message) : new Error(message);
      }
      return unwrapRfeEnvelope(parseToolJson(tool, outcome.value.content)) as T;
    },
  };
}

/** The provider for a configured project, beside the failure policy its profile declares. */
export interface CreatedCodeIntelligence {
  readonly provider: RailsFlowExplorerProvider;
  /** From the profile: a failed collection degrades instead of throwing when true. */
  readonly failOpen: boolean;
}

/** Instantiate the configured CodeIntelligenceProvider for a project, or null if disabled. */
export function createCodeIntelligenceProvider(options: {
  readonly profile: ProjectProfile;
  readonly projectRoot: string;
  readonly expectedRevision?: string;
  readonly workflowId?: string;
  readonly registry?: RegistryLocation;
}): CreatedCodeIntelligence | null {
  const cfg = options.profile.codeIntelligence;
  if (!cfg || cfg.provider !== 'rails-flow-explorer') {
    return null;
  }
  return {
    provider: new RailsFlowExplorerProvider({
      caller: createExternalMcpCodeIntelligenceCaller(
        options.projectRoot,
        cfg.serverId,
        options.workflowId,
        options.registry,
      ),
      ...(options.expectedRevision !== undefined
        ? { expectedRevision: options.expectedRevision }
        : {}),
      requireFreshRevision: cfg.requireFreshRevision,
    }),
    // The failure policy travels with the provider, so a caller cannot reach the one
    // without also holding the other: a profile's failOpen can no longer be dropped.
    failOpen: cfg.failOpen,
  };
}

const execFileAsync = promisify(execFile);

async function gitLines(projectRoot: string, ...args: string[]): Promise<string[]> {
  const { stdout } = await execFileAsync('git', ['-C', projectRoot, ...args], { timeout: 10_000 });
  return stdout
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);
}

/** Files committed on this branch since it left the default branch; on the default branch, the latest commit. */
async function committedChangedFiles(projectRoot: string): Promise<string[]> {
  for (const upstream of ['origin/HEAD', 'origin/main', 'origin/master']) {
    try {
      const [base] = await gitLines(projectRoot, 'merge-base', upstream, 'HEAD');
      const files = base ? await gitLines(projectRoot, 'diff', '--name-only', base, 'HEAD') : [];
      if (files.length > 0) return files;
    } catch {
      // no such remote ref here; try the next default-branch name
    }
  }
  return gitLines(projectRoot, 'diff', '--name-only', 'HEAD~1', 'HEAD');
}

/**
 * The files a feature run changed: working-tree changes, or once those are committed, the branch's commits.
 * The provider turns them into class-name queries, which a spec title can never do: with an empty list the graph
 * is built from the title alone and often matches nothing. Outside a git work tree this is [], and rfe-mcp
 * derives the changes itself.
 */
async function featureChangedFiles(projectRoot: string): Promise<string[]> {
  try {
    const [tracked, untracked] = await Promise.all([
      gitLines(projectRoot, 'diff', '--name-only', 'HEAD'),
      gitLines(projectRoot, 'ls-files', '--others', '--exclude-standard'),
    ]);
    const uncommitted = [...new Set([...tracked, ...untracked])];
    return uncommitted.length > 0 ? uncommitted : await committedChangedFiles(projectRoot);
  } catch {
    return [];
  }
}

/** Save an impact snapshot of the working-tree changes for a feature run, or null when the profile has no code intelligence. */
export async function collectFeatureImpact(options: {
  readonly profile: ProjectProfile;
  readonly projectRoot: string;
  readonly featureId: string;
  readonly query: string;
}): Promise<StageIntelligenceOutcome | null> {
  const created = createCodeIntelligenceProvider({ ...options, workflowId: options.featureId });
  if (!created) return null;
  try {
    const { registeredId } = await created.provider.discoverProject(options.projectRoot);
    return await collectImpactSnapshot({
      provider: created.provider,
      projectRoot: options.projectRoot,
      runId: options.featureId,
      repoId: registeredId,
      query: options.query,
      changedFiles: await featureChangedFiles(options.projectRoot),
      failOpen: created.failOpen,
    });
  } catch (err) {
    if (!created.failOpen) throw err;
    return { status: 'degraded', reason: err instanceof Error ? err.message : String(err) };
  }
}

/** collectFeatureImpact for a kit feature run: the profile and the spec title (as query) come from disk. */
export async function collectFeatureImpactForRun(
  projectRoot: string,
  featureId: string,
): Promise<StageIntelligenceOutcome | null> {
  assertSafeIdSegment(featureId);
  const yaml = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
  const profile = parseProfileYaml(yaml);
  const specDir = path.join(projectRoot, 'docs', 'specifications', 'features', featureId);
  const spec = await loadSpecification(specDir);
  if (!profile.ok || !spec.ok) return null;
  return collectFeatureImpact({
    profile: profile.value,
    projectRoot,
    featureId,
    query: spec.value.title,
  });
}
