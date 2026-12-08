// packages/core/src/code-intelligence/rails-flow-provider.ts
//
// SDK-free adapter implementing CodeIntelligenceProvider on top of Rails Flow Explorer's
// read-only rfe_* MCP tool contract (via an injected CodeIntelligenceToolCaller).

import path from 'node:path';
import type {
  CodeIntelligenceProvider,
  CodeIntelligenceToolCaller,
  EdgeExplanation,
  PathResult,
  ProviderCapabilities,
  SearchFeatureResult,
  SnapshotProvenance,
  SymbolDetail,
  CallerVerificationSummary,
  SymbolImpact,
  TypedImpactAnalysis,
} from '@agentic-sdlc-kit/contracts';
import { TypedImpactAnalysisSchema } from '@agentic-sdlc-kit/contracts';
import {
  buildProvenance,
  toEdgeSummary,
  toEvidence,
  toImpactCaller,
  STATIC_CALLER_CAVEAT,
  toSymbolSummary,
  type RfeEdgeItem,
  type RfeEvidenceItem,
  type RfeNodeItem,
  type RfeRepoItem,
  dedupeCallers,
  mergeNodeLists,
  railsClassAnchors,
  readRfeVerification,
  toCallerVerification,
  type RfeVerificationItem,
} from './rails-flow-mapping.js';

interface RfeHealth {
  readonly status: string;
  readonly provider: {
    readonly status: string;
    readonly version?: string;
    readonly error?: string;
  };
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
  readonly textualReferences?: RfeNodeItem[];
  readonly verification?: RfeVerificationItem;
}

interface RfeImpactPayload {
  readonly repository: string;
  readonly revision: string;
  readonly focusNodeId: string;
  readonly directCallers: RfeNodeItem[];
  readonly transitiveCallers: RfeNodeItem[];
  readonly dataDependents?: RfeNodeItem[];
  readonly relatedTests: RfeNodeItem[];
  readonly textualReferences?: RfeNodeItem[];
  readonly verification?: RfeVerificationItem;
}

export interface RailsFlowProviderOptions {
  readonly caller: CodeIntelligenceToolCaller;
  readonly expectedRevision?: string;
  readonly requireFreshRevision?: boolean;
}

/** The class name a node id names, when the node is a class; undefined for files and routes. */
function anchorQueryFor(symbolId: string): string | undefined {
  return /^(model|service|controller|job):(.+)$/.exec(symbolId)?.[2];
}

/** One entry per caller id across the queries. The strongest verdict wins, so a confirmed caller is never shown as unverified. */
function mergeCallers(reports: readonly RfeChangedImpactPayload[]): RfeNodeItem[] {
  const byId = new Map<string, RfeNodeItem>();
  for (const node of reports.flatMap((r) => r.directCallers)) {
    const prior = byId.get(node.id);
    if (!prior || (node.verification === 'confirmed' && prior.verification !== 'confirmed'))
      byId.set(node.id, node);
  }
  return [...byId.values()];
}

/** The changed-file verdict: counts come from the merged callers, and the status from the weakest report. */
function changedCallerVerification(
  raw: RfeChangedImpactPayload,
  reports: readonly RfeChangedImpactPayload[],
): CallerVerificationSummary | undefined {
  const summaries = reports.flatMap((r) => (r.verification ? [r.verification] : []));
  const [first] = summaries;
  if (!first) return undefined;
  const weakest = summaries.find((s) => s.status !== 'ok') ?? first;
  return toCallerVerification({
    status: weakest.status,
    ...(weakest.reason ? { reason: weakest.reason } : {}),
    confirmed: raw.directCallers.filter((c) => c.verification === 'confirmed').length,
    unverified: raw.directCallers.filter((c) => c.verification === 'unverified').length,
    addedFromSource: raw.directCallers.filter((c) => c.id.startsWith('source-reference:')).length,
    limitations: [...new Set(summaries.flatMap((s) => s.limitations))],
  });
}

/** One changed-impact answer from several: the first report's snapshot, every relationship from all. */
function mergeChangedImpact(reports: readonly RfeChangedImpactPayload[]): RfeChangedImpactPayload {
  const [first] = reports;
  if (first === undefined) throw new Error('no changed-impact report to merge');
  const from = (pick: (r: RfeChangedImpactPayload) => RfeNodeItem[]): RfeNodeItem[] =>
    mergeNodeLists(reports.map(pick));
  return {
    repository: first.repository,
    revision: first.revision,
    changedFiles: first.changedFiles,
    matchedSymbols: from((r) => r.matchedSymbols),
    directCallers: mergeCallers(reports),
    transitiveCallers: from((r) => r.transitiveCallers),
    textualReferences: from((r) => r.textualReferences ?? []),
    dataDependents: from((r) => r.dataDependents ?? []),
    relatedTests: from((r) => r.relatedTests),
    unverifiedNotes: [...new Set(reports.flatMap((r) => r.unverifiedNotes))],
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

  private provenance(repository: string, revision: string): SnapshotProvenance {
    return buildProvenance(repository, revision, this.expectedRevision, this.requireFreshRevision);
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

  /** Reachability of rails-ai-context as RFE reports it, not merely that the server answers. */
  async health(): Promise<{ ok: boolean; details?: string }> {
    try {
      const res = await this.caller.call<RfeHealth>('rfe_health', {});
      if (res.provider.status === 'reachable')
        return { ok: true, details: res.provider.version ?? 'reachable' };
      return { ok: false, details: res.provider.error ?? res.status };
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
    return { registeredId: match.id, provenance: this.provenance(match.path, match.revision) };
  }

  async searchFeature(repoId: string, query: string, limit?: number): Promise<SearchFeatureResult> {
    const res = await this.caller.call<{
      repository: string;
      revision: string;
      notes?: string[];
      matches: RfeNodeItem[];
    }>('rfe_search_feature', { repoId, query, ...(limit ? { limit } : {}) });
    return {
      provenance: this.provenance(res.repository, res.revision),
      notes: res.notes ?? [],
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

  async getSymbol(repoId: string, query: string, symbolId: string): Promise<SymbolDetail> {
    const res = await this.caller.call<{
      repository: string;
      revision: string;
      node: RfeNodeItem;
      incoming: RfeEdgeItem[];
      outgoing: RfeEdgeItem[];
    }>('rfe_get_symbol', { repoId, query, symbol: symbolId });
    return {
      provenance: this.provenance(res.repository, res.revision),
      symbol: toSymbolSummary(res.node),
      incoming: res.incoming.map(toEdgeSummary),
      outgoing: res.outgoing.map(toEdgeSummary),
    };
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

  async findPath(
    repoId: string,
    query: string,
    sourceId: string,
    targetId: string,
  ): Promise<PathResult> {
    const res = await this.caller.call<{ repository: string; revision: string; path: string[] }>(
      'rfe_find_path',
      { repoId, query, sourceId, targetId },
    );
    return { provenance: this.provenance(res.repository, res.revision), path: res.path };
  }

  async analyzeImpact(
    repoId: string,
    query: string,
    changedFiles: string[],
  ): Promise<TypedImpactAnalysis> {
    // Callers depend on the query that scopes the analysis, so each changed class is analysed under its
    // own name, and the feature query adds its context. The answers are merged, keeping every node once.
    const queries = [...new Set([...railsClassAnchors(changedFiles), query])];
    const reports: RfeChangedImpactPayload[] = [];
    for (const q of queries) {
      reports.push(
        await this.caller.call<RfeChangedImpactPayload>('rfe_get_changed_impact', {
          repoId,
          query: q,
          files: changedFiles,
        }),
      );
    }
    // Each report's verification is checked here, and only the checked reports go on to the merge.
    const checked = reports.map((report) => ({
      ...report,
      verification: readRfeVerification(report.verification, 'rfe_get_changed_impact'),
    }));
    const raw = mergeChangedImpact(checked);
    const callerVerification = changedCallerVerification(raw, checked);
    const callers = dedupeCallers(raw.directCallers, raw.transitiveCallers);
    return TypedImpactAnalysisSchema.parse({
      provenance: this.provenance(raw.repository, raw.revision),
      changedFiles: raw.changedFiles,
      matchedSymbols: raw.matchedSymbols.map(toSymbolSummary),
      invocationCallers: {
        direct: callers.direct.map(toImpactCaller),
        transitive: callers.transitive.map(toImpactCaller),
      },
      dataDependencies: (raw.dataDependents ?? []).map((n) => ({
        ...toSymbolSummary(n),
        relation: 'data_dependency',
        confidence: 'inferred',
      })),
      relatedTests: raw.relatedTests.map(toSymbolSummary),
      unverifiedRisks: [
        ...raw.unverifiedNotes,
        STATIC_CALLER_CAVEAT,
        ...(callerVerification?.limitations ?? []),
      ],
      textualReferences: (raw.textualReferences ?? []).map(toSymbolSummary),
      ...(callerVerification ? { callerVerification } : {}),
    });
  }

  async symbolImpact(repoId: string, query: string, symbolId: string): Promise<SymbolImpact> {
    // The feature query decides which relationships the analysis traces, so a class's callers can
    // vanish when a lowercase feature word is used. A symbol's impact is anchored to its own name.
    const raw = await this.caller.call<RfeImpactPayload>('rfe_impact_analysis', {
      repoId,
      query: anchorQueryFor(symbolId) ?? query,
      focusNodeId: symbolId,
    });
    const verification = readRfeVerification(raw.verification, 'rfe_impact_analysis');
    return {
      provenance: this.provenance(raw.repository, raw.revision),
      focusSymbolId: raw.focusNodeId,
      directCallers: raw.directCallers.map(toImpactCaller),
      transitiveCallers: raw.transitiveCallers.map(toImpactCaller),
      dataDependencies: (raw.dataDependents ?? []).map((n) => ({
        ...toSymbolSummary(n),
        relation: 'data_dependency',
        confidence: 'inferred',
      })),
      relatedTests: raw.relatedTests.map(toSymbolSummary),
      unverifiedRisks: [STATIC_CALLER_CAVEAT, ...(verification?.limitations ?? [])],
      ...(raw.textualReferences
        ? { textualReferences: raw.textualReferences.map(toSymbolSummary) }
        : {}),
      ...(verification ? { callerVerification: toCallerVerification(verification) } : {}),
    };
  }

  async explainEdge(repoId: string, query: string, edgeId: string): Promise<EdgeExplanation> {
    const res = await this.caller.call<{
      repository: string;
      revision: string;
      edge: RfeEdgeItem;
      evidence: RfeEvidenceItem[];
    }>('rfe_explain_edge', { repoId, query, edgeId });
    return {
      provenance: this.provenance(res.repository, res.revision),
      edge: toEdgeSummary(res.edge),
      evidence: res.evidence.map(toEvidence),
    };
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
    const { repos } = await this.caller.call<{ repos: RfeRepoItem[] }>('rfe_list_repositories', {});
    const repo = repos.find((r) => r.id === repoId);
    if (!repo) {
      throw new Error(`Repository is not registered in Rails Flow Explorer: ${repoId}`);
    }
    const refreshed = await this.caller.call<{ repoId: string; branch: string; revision: string }>(
      'rfe_refresh_graph',
      { repoId },
    );
    return this.provenance(repo.path, refreshed.revision);
  }
}
