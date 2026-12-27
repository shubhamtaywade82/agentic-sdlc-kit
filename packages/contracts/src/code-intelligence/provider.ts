// packages/contracts/src/code-intelligence/provider.ts
//
// Provider-neutral Code Intelligence contracts (RFE <-> Agentic SDLC Kit).
// Defines snapshot provenance, typed blast-radius impact, provider capability
// metadata, and the per-project configuration surface. No provider name or
// provider-internal class appears here: a second provider implements the same
// interface.

import { z } from 'zod';

export const ConfidenceTierSchema = z.enum(['explicit', 'inferred', 'observed']);
export type ConfidenceTier = z.infer<typeof ConfidenceTierSchema>;

export const CodeIntelligenceSnapshotKindSchema = z.enum([
  'project-profile',
  'architecture-context',
  'impact-analysis',
  'verification-context',
]);
export type CodeIntelligenceSnapshotKind = z.infer<typeof CodeIntelligenceSnapshotKindSchema>;

export const ProviderCapabilitiesSchema = z
  .object({
    providerId: z.string().min(1),
    version: z.string().min(1),
    languages: z.array(z.string().min(1)),
    frameworks: z.array(z.string().min(1)),
    supportsImpactAnalysis: z.boolean(),
    supportsChangedFilesImpact: z.boolean(),
    supportsRuntimeObservation: z.boolean(),
  })
  .strict();
export type ProviderCapabilities = z.infer<typeof ProviderCapabilitiesSchema>;

export const SnapshotProvenanceSchema = z
  .object({
    repository: z.string().min(1),
    revision: z.string().min(1),
    dirty: z.boolean(),
    dirtyHash: z.string().optional(),
    generatedAt: z.string().min(1),
    stale: z.boolean(),
    sources: z.array(z.string().min(1)),
  })
  .strict();
export type SnapshotProvenance = z.infer<typeof SnapshotProvenanceSchema>;

/** Why a symbol was returned for a query: its label, its file, or only because it is an entrypoint. */
export const MatchReasonSchema = z.enum(['label', 'file', 'entrypoint']);
export type MatchReason = z.infer<typeof MatchReasonSchema>;

export const CodeSymbolSummarySchema = z
  .object({
    id: z.string().min(1),
    kind: z.string().min(1),
    label: z.string().min(1),
    file: z.string().optional(),
    matchedBy: MatchReasonSchema.optional(),
  })
  .strict();
export type CodeSymbolSummary = z.infer<typeof CodeSymbolSummarySchema>;

/** `confirmed`: the source resolves the caller's reference to the symbol. `unverified`: only the provider reported it. */
export const CallerVerdictSchema = z.enum(['confirmed', 'unverified']);
export type CallerVerdict = z.infer<typeof CallerVerdictSchema>;

export const ImpactCallerSummarySchema = CodeSymbolSummarySchema.extend({
  confidence: ConfidenceTierSchema,
  verification: CallerVerdictSchema.optional(),
  relation: z.string().min(1).optional(),
  lines: z.array(z.number().int().positive()).optional(),
}).strict();
export type ImpactCallerSummary = z.infer<typeof ImpactCallerSummarySchema>;

export const CallerVerificationStatusSchema = z.enum(['ok', 'unavailable', 'failed', 'skipped']);
export type CallerVerificationStatus = z.infer<typeof CallerVerificationStatusSchema>;

/** How far the caller list was checked against source, and what the check does not establish. */
export const CallerVerificationSummarySchema = z
  .object({
    status: CallerVerificationStatusSchema,
    reason: z.string().min(1).optional(),
    confirmed: z.number().int().nonnegative(),
    unverified: z.number().int().nonnegative(),
    addedFromSource: z.number().int().nonnegative(),
    limitations: z.array(z.string().min(1)),
  })
  .strict();
export type CallerVerificationSummary = z.infer<typeof CallerVerificationSummarySchema>;

export const DataDependencySummarySchema = CodeSymbolSummarySchema.extend({
  relation: z.string().min(1),
  confidence: ConfidenceTierSchema,
}).strict();
export type DataDependencySummary = z.infer<typeof DataDependencySummarySchema>;

export const CodeEdgeSummarySchema = z
  .object({
    id: z.string().min(1),
    kind: z.string().min(1),
    source: z.string().min(1),
    target: z.string().min(1),
    confidence: ConfidenceTierSchema,
  })
  .strict();
export type CodeEdgeSummary = z.infer<typeof CodeEdgeSummarySchema>;

export const CodeEvidenceSchema = z
  .object({
    provider: z.string().min(1),
    kind: z.string().min(1),
    file: z.string().optional(),
    description: z.string(),
  })
  .strict();
export type CodeEvidence = z.infer<typeof CodeEvidenceSchema>;

export const TypedImpactAnalysisSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    changedFiles: z.array(z.string()),
    matchedSymbols: z.array(CodeSymbolSummarySchema),
    invocationCallers: z
      .object({
        direct: z.array(ImpactCallerSummarySchema),
        transitive: z.array(ImpactCallerSummarySchema),
      })
      .strict(),
    dataDependencies: z.array(DataDependencySummarySchema),
    relatedTests: z.array(CodeSymbolSummarySchema),
    unverifiedRisks: z.array(z.string()),
    /** Non-Ruby matches, such as documentation and frontend files. They are references, not callers. */
    textualReferences: z.array(CodeSymbolSummarySchema).optional(),
    callerVerification: CallerVerificationSummarySchema.optional(),
    /** True when the provider cut at least one list, false when it said that all are whole. Absent when it did not say. */
    truncated: z.boolean().optional(),
  })
  .strict();
export type TypedImpactAnalysis = z.infer<typeof TypedImpactAnalysisSchema>;

/**
 * What the source alone says about a change: its confirmed direct callers and tests. `notComputed` names the parts of
 * a TypedImpactAnalysis that are absent here, because absent and empty are different answers.
 */
export const SourceImpactAnalysisSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    scope: z.literal('source'),
    changedFiles: z.array(z.string()),
    matchedSymbols: z.array(CodeSymbolSummarySchema),
    invocationCallers: z.object({ direct: z.array(ImpactCallerSummarySchema) }).strict(),
    relatedTests: z.array(CodeSymbolSummarySchema),
    notComputed: z.array(z.string().min(1)),
    unverifiedRisks: z.array(z.string()),
    callerVerification: CallerVerificationSummarySchema.optional(),
    /** As on an impact analysis: whether the provider cut a list. */
    truncated: z.boolean().optional(),
  })
  .strict();
export type SourceImpactAnalysis = z.infer<typeof SourceImpactAnalysisSchema>;

export const SymbolImpactSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    focusSymbolId: z.string().min(1),
    directCallers: z.array(ImpactCallerSummarySchema),
    transitiveCallers: z.array(ImpactCallerSummarySchema),
    dataDependencies: z.array(DataDependencySummarySchema),
    relatedTests: z.array(CodeSymbolSummarySchema),
    unverifiedRisks: z.array(z.string()),
    textualReferences: z.array(CodeSymbolSummarySchema).optional(),
    callerVerification: CallerVerificationSummarySchema.optional(),
    /** True when the provider cut at least one list, false when it said that all are whole. Absent when it did not say. */
    truncated: z.boolean().optional(),
  })
  .strict();
export type SymbolImpact = z.infer<typeof SymbolImpactSchema>;

export const SymbolDetailSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    symbol: CodeSymbolSummarySchema,
    incoming: z.array(CodeEdgeSummarySchema),
    outgoing: z.array(CodeEdgeSummarySchema),
    /** As on an impact analysis: whether the provider cut a list. */
    truncated: z.boolean().optional(),
  })
  .strict();
export type SymbolDetail = z.infer<typeof SymbolDetailSchema>;

export const EdgeExplanationSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    edge: CodeEdgeSummarySchema,
    evidence: z.array(CodeEvidenceSchema),
  })
  .strict();
export type EdgeExplanation = z.infer<typeof EdgeExplanationSchema>;

export const SearchFeatureResultSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    notes: z.array(z.string()),
    matches: z.array(CodeSymbolSummarySchema),
    /** As on an impact analysis: whether the provider cut a list. */
    truncated: z.boolean().optional(),
  })
  .strict();
export type SearchFeatureResult = z.infer<typeof SearchFeatureResultSchema>;

export const PathResultSchema = z
  .object({
    provenance: SnapshotProvenanceSchema,
    path: z.array(z.string()),
  })
  .strict();
export type PathResult = z.infer<typeof PathResultSchema>;

export const CodeIntelligenceConfigSchema = z
  .object({
    // Any kebab-case provider id: the profile records which provider a stack pack contributed
    // (ADR-0045), and the provider adapter registry — not this enum — decides which ids it can
    // instantiate. A contributed id with no adapter fails closed at use time, never at parse time.
    provider: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,39}$/, 'lowercase letters, digits and hyphens')
      .default('none'),
    serverId: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,39}$/, 'lowercase letters, digits and hyphens')
      .default('none'),
    failOpen: z.boolean().default(true),
    requireFreshRevision: z.boolean().default(true),
  })
  .strict()
  // Neutral inference (ADR-0045): a section that names a provider but not its server reaches the
  // provider through the server of the same id — the common case, and the shape hand-written
  // sections had before serverId existed as a separate field. An explicit serverId always wins.
  .transform((cfg) =>
    cfg.serverId === 'none' && cfg.provider !== 'none' ? { ...cfg, serverId: cfg.provider } : cfg,
  );
export type CodeIntelligenceConfig = z.infer<typeof CodeIntelligenceConfigSchema>;

export interface CodeIntelligenceToolCaller {
  call<T = unknown>(tool: string, args: Record<string, unknown>): Promise<T>;
}

export interface CodeIntelligenceProvider {
  capabilities(): Promise<ProviderCapabilities>;
  health(): Promise<{ ok: boolean; details?: string }>;
  discoverProject(repoPath: string): Promise<{
    registeredId: string;
    provenance: SnapshotProvenance;
  }>;
  searchFeature(repoId: string, query: string, limit?: number): Promise<SearchFeatureResult>;
  getFeatureGraph(
    repoId: string,
    query: string,
    options?: { mode?: string; focus?: string; maxDepth?: number },
  ): Promise<unknown>;
  getSymbol(repoId: string, query: string, symbolId: string): Promise<SymbolDetail>;
  getSource(
    repoId: string,
    filePath: string,
    range?: { startLine?: number; endLine?: number },
  ): Promise<{ file: string; startLine: number; endLine: number; content: string }>;
  findPath(repoId: string, query: string, sourceId: string, targetId: string): Promise<PathResult>;
  analyzeImpact(
    repoId: string,
    query: string,
    changedFiles: string[],
  ): Promise<TypedImpactAnalysis>;
  /** The quick answer from source, or the full one when the provider has no quick one. */
  analyzeSourceImpact?(
    repoId: string,
    query: string,
    changedFiles: string[],
  ): Promise<SourceImpactAnalysis | TypedImpactAnalysis>;
  symbolImpact(repoId: string, query: string, symbolId: string): Promise<SymbolImpact>;
  explainEdge(repoId: string, query: string, edgeId: string): Promise<EdgeExplanation>;
  getTestTargets(repoId: string, query: string, changedFiles: string[]): Promise<string[]>;
  refreshIndex(repoId: string): Promise<SnapshotProvenance>;
}
