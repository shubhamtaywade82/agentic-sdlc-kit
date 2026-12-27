// packages/core/src/code-intelligence/rails-flow-provider.ts
//
// SDK-free adapter implementing CodeIntelligenceProvider on top of Rails Flow Explorer's
// read-only rfe_* MCP tool contract (via an injected CodeIntelligenceToolCaller).

import path from 'node:path';
import type {
  CallerVerificationSummary,
  CodeIntelligenceProvider,
  CodeIntelligenceToolCaller,
  EdgeExplanation,
  PathResult,
  ProviderCapabilities,
  SearchFeatureResult,
  SnapshotProvenance,
  SourceImpactAnalysis,
  SymbolDetail,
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
  toCallerVerification,
  readRfeVerification,
  railsClassAnchors,
  type RfeEdgeItem,
  type RfeEvidenceItem,
  type RfeNodeItem,
  type RfeRepoItem,
} from './rails-flow-mapping.js';
import { dedupeCallers } from './flow-provider/dedupe.js';
import {
  anchorQueryFor,
  changedCallerVerification,
  mergeChangedImpact,
} from './flow-provider/changed-impact.js';
import { ProviderInputError } from './flow-provider/input-error.js';
import type { RfeChangedImpactPayload, RfeImpactPayload } from './flow-provider/payloads.js';
import { isSourceImpact, toSourceImpact } from './flow-provider/source-impact.js';
import { checkHealth, railsFlowCapabilities } from './flow-provider/status.js';
import { TRUNCATED_CAVEAT, truncation } from './flow-provider/truncation.js';

export interface RailsFlowProviderOptions {
  readonly caller: CodeIntelligenceToolCaller;
  readonly expectedRevision?: string;
  readonly requireFreshRevision?: boolean;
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
    return railsFlowCapabilities();
  }

  async health(): Promise<{ ok: boolean; details?: string }> {
    return checkHealth(this.caller);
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
      truncated?: boolean;
    }>('rfe_search_feature', { repoId, query, ...(limit ? { limit } : {}) });
    return {
      provenance: this.provenance(res.repository, res.revision),
      notes: res.notes ?? [],
      matches: res.matches.map(toSymbolSummary),
      ...truncation([res.truncated]),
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
      truncated?: boolean;
    }>('rfe_get_symbol', { repoId, query, symbol: symbolId });
    return {
      provenance: this.provenance(res.repository, res.revision),
      symbol: toSymbolSummary(res.node),
      incoming: res.incoming.map(toEdgeSummary),
      outgoing: res.outgoing.map(toEdgeSummary),
      ...truncation([res.truncated]),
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
    return this.fullImpact(await this.collectChangedImpact(repoId, query, changedFiles));
  }

  private fullImpact(checked: RfeChangedImpactPayload[]): TypedImpactAnalysis {
    const raw = mergeChangedImpact(checked);
    const callerVerification = changedCallerVerification(raw, checked, toCallerVerification);
    const callers = dedupeCallers(raw.directCallers, raw.transitiveCallers);
    return this.typedImpact(raw, callers, callerVerification);
  }

  /**
   * The quick part of analyzeImpact, read from source without loading the application. An older provider
   * ignores the argument or does not take it, and then the caller gets the full analysis, not a mislabelled one.
   */
  async analyzeSourceImpact(
    repoId: string,
    query: string,
    changedFiles: string[],
  ): Promise<SourceImpactAnalysis | TypedImpactAnalysis> {
    const anchor = railsClassAnchors(changedFiles)[0] ?? query;
    const raw = await this.askChangedImpact(repoId, anchor, changedFiles, {
      sourceOnly: true,
    }).catch((err: unknown) => {
      if (err instanceof ProviderInputError) return null;
      throw err;
    });
    if (raw === null) return this.analyzeImpact(repoId, query, changedFiles);
    if (!isSourceImpact(raw)) {
      // The argument was ignored, so this is the full answer for the first query: only the others are asked.
      const known = new Map([[anchor, raw]]);
      return this.fullImpact(await this.collectChangedImpact(repoId, query, changedFiles, known));
    }
    return toSourceImpact(raw, {
      provenance: this.provenance(raw.repository, raw.revision),
      callerVerification: raw.verification && toCallerVerification(raw.verification),
      caveat: STATIC_CALLER_CAVEAT,
      toSymbol: toSymbolSummary,
      toCaller: toImpactCaller,
    });
  }

  /** One changed-impact answer. Its verification is checked here, so no unchecked one reaches a mapping. */
  private async askChangedImpact(
    repoId: string,
    query: string,
    files: string[],
    options: { readonly sourceOnly?: true } = {},
  ): Promise<RfeChangedImpactPayload> {
    const report = await this.caller.call<RfeChangedImpactPayload>('rfe_get_changed_impact', {
      repoId,
      query,
      files,
      ...options,
    });
    const verification = readRfeVerification(report.verification, 'rfe_get_changed_impact');
    return { ...report, verification };
  }

  /** One changed-impact report per query: each changed class under its own name, then the feature query. */
  private async collectChangedImpact(
    repoId: string,
    query: string,
    changedFiles: string[],
    known: ReadonlyMap<string, RfeChangedImpactPayload> = new Map(),
  ): Promise<RfeChangedImpactPayload[]> {
    // Callers depend on the query that scopes the analysis, so each changed class is analysed under its
    // own name, and the feature query adds its context. The answers are merged, keeping every node once.
    const queries = [...new Set([...railsClassAnchors(changedFiles), query])];
    const reports: RfeChangedImpactPayload[] = [];
    for (const q of queries) {
      reports.push(known.get(q) ?? (await this.askChangedImpact(repoId, q, changedFiles)));
    }
    return reports;
  }

  private typedImpact(
    raw: RfeChangedImpactPayload,
    callers: { direct: RfeNodeItem[]; transitive: RfeNodeItem[] },
    callerVerification: CallerVerificationSummary | undefined,
  ): TypedImpactAnalysis {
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
        ...(raw.truncated === true ? [TRUNCATED_CAVEAT] : []),
        ...(callerVerification?.limitations ?? []),
      ],
      textualReferences: (raw.textualReferences ?? []).map(toSymbolSummary),
      ...(callerVerification ? { callerVerification } : {}),
      ...truncation([raw.truncated]),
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
      unverifiedRisks: [
        STATIC_CALLER_CAVEAT,
        ...(raw.truncated === true ? [TRUNCATED_CAVEAT] : []),
        ...(verification?.limitations ?? []),
      ],
      ...(raw.textualReferences
        ? { textualReferences: raw.textualReferences.map(toSymbolSummary) }
        : {}),
      ...(verification ? { callerVerification: toCallerVerification(verification) } : {}),
      ...truncation([raw.truncated]),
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
