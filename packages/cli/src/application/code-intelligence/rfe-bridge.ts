// packages/cli/src/application/code-intelligence/rfe-bridge.ts
//
// Bridges @agentic-sdlc-kit/core's SDK-free RailsFlowExplorerProvider to the CLI's
// ADR-0029 external-mcp tool broker (`callExternalTool`), keeping MCP SDK imports
// strictly confined to packages/cli/src/application/external-mcp/.

import type {
  CodeIntelligenceToolCaller,
  ExternalMcpServer,
  ProjectProfile,
} from '@agentic-sdlc-kit/contracts';
import { ExternalMcpServerSchema } from '@agentic-sdlc-kit/contracts';
import {
  RailsFlowExplorerProvider,
  collectImpactSnapshot,
  loadSpecification,
  parseProfileYaml,
  type StageIntelligenceOutcome,
} from '@agentic-sdlc-kit/core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { callExternalTool } from '../external-mcp/index.js';

/**
 * The rfe_* tools granted under repository.read. rfe_refresh_graph is absent on purpose: it
 * rewrites the graph index, so a read grant would authorize a mutation. Through this broker,
 * RailsFlowExplorerProvider.refreshIndex therefore fails closed as not_granted. Grant the tool
 * under a mutating capability, on a deliberately configured server, to make it reachable.
 */
export const RFE_READ_ONLY_TOOLS = [
  'rfe_list_repositories',
  'rfe_search_feature',
  'rfe_get_feature_graph',
  'rfe_get_symbol',
  'rfe_get_source',
  'rfe_find_path',
  'rfe_impact_analysis',
  'rfe_explain_edge',
  'rfe_get_changed_impact',
] as const;

/** Build an ExternalMcpServer configuration granting read-only access to the 9 read-only rfe_* tools. */
export function defaultRfeMcpServerConfig(options?: {
  readonly serverId?: string;
  readonly command?: string;
  readonly args?: readonly string[];
}): ExternalMcpServer {
  return ExternalMcpServerSchema.parse({
    id: options?.serverId ?? 'rails-flow-explorer',
    enabled: true,
    command: options?.command ?? 'rfe-mcp',
    args: [...(options?.args ?? ['--transport', 'stdio'])],
    // rfe-mcp spawns rails-ai-context: without the Ruby gem env (rvm) every tool call fails.
    // RFE_DB_PATH keeps rfe-mcp's cache out of the Rails app (its default is under cwd).
    envAllowlist: ['GEM_HOME', 'GEM_PATH', 'MY_RUBY_HOME', 'RUBY_VERSION', 'RFE_DB_PATH'],
    protocol: 'legacy',
    timeoutMs: 30_000,
    maxInputBytes: 16_384,
    maxOutputBytes: 262_144,
    tools: RFE_READ_ONLY_TOOLS.map((name) => ({
      name,
      capability: 'repository.read',
    })),
  });
}

/** rfe-mcp nests payloads under `data`; lift them, keeping provenance fields beside them. */
function unwrapRfeEnvelope(parsed: unknown): unknown {
  if (typeof parsed !== 'object' || parsed === null) return parsed;
  const record = parsed as Record<string, unknown>;
  if (!('schemaVersion' in record) || typeof record.data !== 'object' || record.data === null) {
    return parsed;
  }
  return { ...record.data, repository: record.repository, revision: record.revision };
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
): CodeIntelligenceToolCaller {
  return {
    async call<T = unknown>(tool: string, args: Record<string, unknown>): Promise<T> {
      const outcome = await callExternalTool(projectRoot, {
        serverId,
        tool,
        args,
        ...(workflowId ? { workflowId } : {}),
      });
      if (outcome.status !== 'success' || !outcome.value) {
        const reason = outcome.reason ?? outcome.status;
        throw new Error(`External code-intelligence tool ${tool} failed: ${reason}`);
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

/**
 * Save an impact snapshot of the working-tree changes for a feature run, or null when the
 * profile has no code intelligence. An empty file list lets rfe-mcp derive changes from git.
 */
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
      changedFiles: [],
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
