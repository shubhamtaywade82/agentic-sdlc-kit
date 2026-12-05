// packages/core/src/code-intelligence/rails-flow-provider.ts
//
// SDK-free adapter implementing CodeIntelligenceProvider on top of Rails Flow Explorer's
// read-only rfe_* MCP tool contract (via an injected CodeIntelligenceToolCaller).

import path from 'node:path';
import type {
  CodeIntelligenceProvider,
  CodeIntelligenceToolCaller,
  CodeSymbolSummary,
  ProviderCapabilities,
  SnapshotProvenance,
  TypedImpactAnalysis,
} from '@agentic-sdlc-kit/contracts';
import { TypedImpactAnalysisSchema } from '@agentic-sdlc-kit/contracts';

interface RfeRepoItem {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly branch: string;
  readonly revision: string;
  readonly updatedAt: string;
}

interface RfeNodeItem {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly file?: string;
}

interface RfeChangedImpactPayload {
  readonly repository: string;
  readonly revision: string;
  readonly changedFiles: string[];
  readonly matchedSymbols: RfeNodeItem[];
  readonly directCallers: RfeNodeItem[];
  readonly transitiveCallers: RfeNodeItem[];
  readonly dataDependents?: RfeNodeItem[];
  readonly relatedTests: RfeNodeItem[];
  readonly unverifiedNotes: string[];
}

export interface RailsFlowProviderOptions {
  readonly caller: CodeIntelligenceToolCaller;
  readonly expectedRevision?: string;
  readonly requireFreshRevision?: boolean;
}

function buildProvenance(
  repository: string,
  revision: string,
  expectedRevision?: string,
  requireFresh = true,
): SnapshotProvenance {
  const dirtyMatch = /\+dirty\.([0-9a-f]+)/.exec(revision);
  const cleanRev = revision.replace(/\+dirty\.[0-9a-f]+$/, '');
  const stale =
    requireFresh &&
    expectedRevision !== undefined &&
    cleanRev !== expectedRevision &&
    revision !== expectedRevision;
  return {
    repository,
    revision,
    dirty: Boolean(dirtyMatch),
    ...(dirtyMatch?.[1] ? { dirtyHash: dirtyMatch[1] } : {}),
    generatedAt: new Date().toISOString(),
    stale,
    sources: ['rails-flow-explorer'],
  };
}

function toSymbolSummary(node: RfeNodeItem): CodeSymbolSummary {
  return {
    id: node.id,
    kind: node.kind,
    label: node.label,
    ...(node.file ? { file: node.file } : {}),
  };
}

export class RailsFlowExplorerProvider implements CodeIntelligenceProvider {
  private readonly caller: CodeIntelligenceToolCaller;
  private readonly expectedRevision?: string;
  private readonly requireFreshRevision: boolean;

  constructor(options: RailsFlowProviderOptions) {
    this.caller = options.caller;
    if (options.expectedRevision !== undefined) this.expectedRevision = options.expectedRevision;
    this.requireFreshRevision = options.requireFreshRevision ?? true;
  }

  async capabilities(): Promise<ProviderCapabilities> {
    return {
      providerId: 'rails-flow-explorer',
      version: '0.1.0',
      languages: ['ruby', 'erb'],
      frameworks: ['rails'],
      supportsImpactAnalysis: true,
      supportsChangedFilesImpact: true,
      supportsRuntimeObservation: false,
    };
  }

  async health(): Promise<{ ok: boolean; details?: string }> {
    try {
      await this.caller.call('rfe_list_repositories', {});
      return { ok: true };
    } catch (err) {
      return { ok: false, details: err instanceof Error ? err.message : String(err) };
    }
  }

  async discoverProject(
    repoPath: string,
  ): Promise<{ registeredId: string; provenance: SnapshotProvenance }> {
    const resolved = path.resolve(repoPath);
    const { repos } = await this.caller.call<{ repos: RfeRepoItem[] }>('rfe_list_repositories', {});
    const match = repos.find((r) => path.resolve(r.path) === resolved);
    if (!match) {
      throw new Error(`Repository is not registered in Rails Flow Explorer: ${resolved}`);
    }
    return {
      registeredId: match.id,
      provenance: buildProvenance(
        match.path,
        match.revision,
        this.expectedRevision,
        this.requireFreshRevision,
      ),
    };
  }

  async searchFeature(
    repoId: string,
    query: string,
  ): Promise<{ provenance: SnapshotProvenance; matches: CodeSymbolSummary[] }> {
    const res = await this.caller.call<{
      repository: string;
      revision: string;
      matches: RfeNodeItem[];
    }>('rfe_search_feature', { repoId, query });
    return {
      provenance: buildProvenance(
        res.repository,
        res.revision,
        this.expectedRevision,
        this.requireFreshRevision,
      ),
      matches: res.matches.map(toSymbolSummary),
    };
  }

  async getFeatureGraph(
    repoId: string,
    query: string,
    options?: { mode?: string; focus?: string; maxDepth?: number },
  ): Promise<unknown> {
    return this.caller.call('rfe_get_feature_graph', {
      repoId,
      query,
      ...(options?.mode ? { mode: options.mode } : {}),
      ...(options?.focus ? { focus: options.focus } : {}),
      ...(options?.maxDepth ? { maxDepth: options.maxDepth } : {}),
    });
  }

  async getSource(
    repoId: string,
    filePath: string,
    range?: { startLine?: number; endLine?: number },
  ): Promise<{ file: string; startLine: number; endLine: number; content: string }> {
    const res = await this.caller.call<{
      file: string;
      startLine: number;
      endLine: number;
      lines: Array<{ number: number; content: string }>;
    }>('rfe_get_source', {
      repoId,
      file: filePath,
      ...(range?.startLine ? { startLine: range.startLine } : {}),
      ...(range?.endLine ? { endLine: range.endLine } : {}),
    });
    return {
      file: res.file,
      startLine: res.startLine,
      endLine: res.endLine,
      content: res.lines.map((l) => `${l.number}: ${l.content}`).join('\n'),
    };
  }

  async analyzeImpact(
    repoId: string,
    query: string,
    changedFiles: string[],
  ): Promise<TypedImpactAnalysis> {
    const raw = await this.caller.call<RfeChangedImpactPayload>('rfe_get_changed_impact', {
      repoId,
      query,
      files: changedFiles,
    });
    const provenance = buildProvenance(
      raw.repository,
      raw.revision,
      this.expectedRevision,
      this.requireFreshRevision,
    );
    return TypedImpactAnalysisSchema.parse({
      provenance,
      changedFiles: raw.changedFiles,
      matchedSymbols: raw.matchedSymbols.map(toSymbolSummary),
      invocationCallers: {
        direct: raw.directCallers.map((n) => ({ ...toSymbolSummary(n), confidence: 'inferred' })),
        transitive: raw.transitiveCallers.map((n) => ({
          ...toSymbolSummary(n),
          confidence: 'inferred',
        })),
      },
      dataDependencies: (raw.dataDependents ?? []).map((n) => ({
        ...toSymbolSummary(n),
        relation: 'data_dependency',
        confidence: 'inferred',
      })),
      relatedTests: raw.relatedTests.map(toSymbolSummary),
      unverifiedRisks: raw.unverifiedNotes,
    });
  }

  async getTestTargets(repoId: string, query: string, changedFiles: string[]): Promise<string[]> {
    const analysis = await this.analyzeImpact(repoId, query, changedFiles);
    const paths = new Set<string>();
    for (const test of analysis.relatedTests) {
      paths.add(test.file ?? test.label);
    }
    return [...paths];
  }

  async refreshIndex(repoId: string): Promise<SnapshotProvenance> {
    // The refresh response names the repository only by id; the provenance field carries the
    // repository path like every other snapshot, so the path is read from the listing first.
    // The listing is a read-only repository.read tool, so no approval or side effect is added.
    const { repos } = await this.caller.call<{ repos: RfeRepoItem[] }>(
      'rfe_list_repositories',
      {},
    );
    const repo = repos.find((r) => r.id === repoId);
    if (!repo) {
      throw new Error(`Repository is not registered in Rails Flow Explorer: ${repoId}`);
    }
    const refreshed = await this.caller.call<{ repoId: string; branch: string; revision: string }>(
      'rfe_refresh_graph',
      { repoId },
    );
    return buildProvenance(
      repo.path,
      refreshed.revision,
      this.expectedRevision,
      this.requireFreshRevision,
    );
  }
}
