// packages/cli/src/application/code-intelligence/flow-provider/source-impact.ts
//
// The quick answer about a change, which the provider reads from the source alone. It keeps apart from the
// full analysis: the lists it cannot give are absent and named, so none of them reads as empty.

import {
  type CallerVerificationSummary,
  type CodeSymbolSummary,
  type ImpactCallerSummary,
  type SnapshotProvenance,
  type SourceImpactAnalysis,
  SourceImpactAnalysisSchema,
} from '@agentic-sdlc-kit/contracts';
import type { RfeChangedImpactPayload, RfeSourceImpactPayload } from './payloads.js';
import { TRUNCATED_CAVEAT, truncation } from './truncation.js';
import type { RfeNodeItem } from './wire.js';

/** The parts of the full analysis that need the application's own graph. */
const NOT_COMPUTED = ['invocationCallers.transitive', 'dataDependencies', 'textualReferences'];

/** What the provider adapter knows of the answer: its snapshot, the checked verdict and how to read a node. */
export interface SourceImpactContext {
  readonly provenance: SnapshotProvenance;
  readonly callerVerification: CallerVerificationSummary | undefined;
  readonly caveat: string;
  readonly toSymbol: (node: RfeNodeItem) => CodeSymbolSummary;
  readonly toCaller: (node: RfeNodeItem) => ImpactCallerSummary;
}

/** Whether the provider answered from source. One that does not know the argument gives its full answer instead. */
export function isSourceImpact(
  payload: RfeChangedImpactPayload | RfeSourceImpactPayload,
): payload is RfeSourceImpactPayload {
  return payload.scope === 'source';
}

export function toSourceImpact(
  raw: RfeSourceImpactPayload,
  context: SourceImpactContext,
): SourceImpactAnalysis {
  const { provenance, callerVerification, caveat, toSymbol, toCaller } = context;
  return SourceImpactAnalysisSchema.parse({
    provenance,
    scope: 'source',
    changedFiles: raw.changedFiles,
    matchedSymbols: raw.matchedSymbols.map(toSymbol),
    invocationCallers: { direct: raw.directCallers.map(toCaller) },
    relatedTests: raw.relatedTests.map(toSymbol),
    notComputed: NOT_COMPUTED,
    unverifiedRisks: [
      ...raw.unverifiedNotes,
      caveat,
      ...(raw.truncated === true ? [TRUNCATED_CAVEAT] : []),
      ...(callerVerification?.limitations ?? []),
    ],
    ...(callerVerification ? { callerVerification } : {}),
    ...truncation([raw.truncated]),
  });
}
