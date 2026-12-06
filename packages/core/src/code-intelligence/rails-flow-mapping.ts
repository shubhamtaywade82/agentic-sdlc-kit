// packages/core/src/code-intelligence/rails-flow-mapping.ts
//
// Maps Rails Flow Explorer's rfe_* payloads onto the provider-neutral contracts. The payload
// shapes below are RFE's; nothing here is exported into the contracts package.

import type {
  CodeEdgeSummary,
  CodeEvidence,
  CodeSymbolSummary,
  ConfidenceTier,
  ImpactCallerSummary,
  SnapshotProvenance,
} from '@agentic-sdlc-kit/contracts';

export interface RfeRepoItem {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly branch: string;
  readonly revision: string;
  readonly updatedAt: string;
}

export interface RfeNodeItem {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly file?: string;
  readonly matchedBy?: 'label' | 'file' | 'entrypoint';
}

export interface RfeEdgeItem {
  readonly id: string;
  readonly kind: string;
  readonly source: string;
  readonly target: string;
  readonly confidence?: string;
}

export interface RfeEvidenceItem {
  readonly provider: string;
  readonly kind: string;
  readonly file?: string;
  readonly description: string;
}

const TIERS: readonly ConfidenceTier[] = ['explicit', 'inferred', 'observed'];

/**
 * Caller and impact answers come from static analysis. References the analysis does not resolve are
 * absent from the answer, so an empty list is never evidence that nothing refers to the symbol.
 */
export const STATIC_CALLER_CAVEAT =
  'Callers are inferred from static analysis and may be incomplete: references the analysis did not resolve are absent, so an empty list is not proof that nothing depends on this symbol.';

/** RFE's own confidence, kept when it is a known tier; anything else is treated as inferred. */
function tierOf(value: string | undefined): ConfidenceTier {
  return TIERS.find((t) => t === value) ?? 'inferred';
}

export function buildProvenance(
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

export function toSymbolSummary(node: RfeNodeItem): CodeSymbolSummary {
  return {
    id: node.id,
    kind: node.kind,
    label: node.label,
    ...(node.file ? { file: node.file } : {}),
    ...(node.matchedBy ? { matchedBy: node.matchedBy } : {}),
  };
}

export function toEdgeSummary(edge: RfeEdgeItem): CodeEdgeSummary {
  return {
    id: edge.id,
    kind: edge.kind,
    source: edge.source,
    target: edge.target,
    confidence: tierOf(edge.confidence),
  };
}

export function toImpactCaller(node: RfeNodeItem): ImpactCallerSummary {
  return { ...toSymbolSummary(node), confidence: 'inferred' };
}

export function toEvidence(item: RfeEvidenceItem): CodeEvidence {
  return {
    provider: item.provider,
    kind: item.kind,
    ...(item.file ? { file: item.file } : {}),
    description: item.description,
  };
}
