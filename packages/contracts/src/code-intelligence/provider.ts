// packages/contracts/src/code-intelligence/provider.ts
//
// Provider-neutral Code Intelligence contracts (RFE <-> Agentic SDLC Kit).
// Defines snapshot provenance, typed blast-radius impact, provider capability
// metadata, and the per-project configuration surface.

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

export const CodeSymbolSummarySchema = z
  .object({
    id: z.string().min(1),
    kind: z.string().min(1),
    label: z.string().min(1),
    file: z.string().optional(),
  })
  .strict();
export type CodeSymbolSummary = z.infer<typeof CodeSymbolSummarySchema>;

export const ImpactCallerSummarySchema = CodeSymbolSummarySchema.extend({
  confidence: ConfidenceTierSchema,
}).strict();
export type ImpactCallerSummary = z.infer<typeof ImpactCallerSummarySchema>;

export const DataDependencySummarySchema = CodeSymbolSummarySchema.extend({
  relation: z.string().min(1),
  confidence: ConfidenceTierSchema,
}).strict();
export type DataDependencySummary = z.infer<typeof DataDependencySummarySchema>;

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
  })
  .strict();
export type TypedImpactAnalysis = z.infer<typeof TypedImpactAnalysisSchema>;

export const CodeIntelligenceConfigSchema = z
  .object({
    provider: z.enum(['none', 'rails-flow-explorer']).default('none'),
    serverId: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,39}$/, 'lowercase letters, digits and hyphens')
      .default('rails-flow-explorer'),
    failOpen: z.boolean().default(true),
    requireFreshRevision: z.boolean().default(true),
  })
  .strict();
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
  searchFeature(
    repoId: string,
    query: string,
  ): Promise<{ provenance: SnapshotProvenance; matches: CodeSymbolSummary[] }>;
  getFeatureGraph(
    repoId: string,
    query: string,
    options?: { mode?: string; focus?: string; maxDepth?: number },
  ): Promise<unknown>;
  getSource(
    repoId: string,
    filePath: string,
    range?: { startLine?: number; endLine?: number },
  ): Promise<{ file: string; startLine: number; endLine: number; content: string }>;
  analyzeImpact(
    repoId: string,
    query: string,
    changedFiles: string[],
  ): Promise<TypedImpactAnalysis>;
  getTestTargets(repoId: string, query: string, changedFiles: string[]): Promise<string[]>;
  refreshIndex(repoId: string): Promise<SnapshotProvenance>;
}
