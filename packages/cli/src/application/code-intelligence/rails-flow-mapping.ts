// packages/core/src/code-intelligence/rails-flow-mapping.ts
//
// Maps Rails Flow Explorer's rfe_* payloads onto the provider-neutral contracts. The payload
// shapes below are RFE's; nothing here is exported into the contracts package.

import type {
  CodeEdgeSummary,
  CodeEvidence,
  CallerVerificationStatus,
  CallerVerificationSummary,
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
  readonly verification?: string;
  readonly relation?: string;
  readonly lines?: number[];
}

/** RFE's caller verification summary, as RFE reports it. */
export interface RfeVerificationItem {
  readonly status: string;
  readonly reason?: string;
  readonly confirmed: number;
  readonly unverified: number;
  readonly addedFromSource: number;
  readonly limitations: string[];
}

/** RFE sent a payload that breaks the contract the kit relies on. Surfaced as this error, never guessed around. */
export class RfeContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RfeContractError';
  }
}

const COUNT_FIELDS = ['confirmed', 'unverified', 'addedFromSource'] as const;

/**
 * Reads RFE's caller verification at the boundary. A missing or null verification is an older RFE build, not an error.
 * A present one must carry its counts and limitations: a guessed default would show an unknown count as zero,
 * or drop a caveat the answer must state.
 */
export function readRfeVerification(raw: unknown, source: string): RfeVerificationItem | undefined {
  if (raw === undefined || raw === null) return undefined;
  const v = raw as Partial<Record<keyof RfeVerificationItem, unknown>>;
  const sound =
    typeof v.status === 'string' &&
    COUNT_FIELDS.every((field) => typeof v[field] === 'number') &&
    Array.isArray(v.limitations) &&
    v.limitations.every((line) => typeof line === 'string');
  if (!sound) {
    throw new RfeContractError(
      `${source} returned a malformed caller verification; the kit will not guess its counts or caveats`,
    );
  }
  return raw as RfeVerificationItem;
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

/**
 * A caller RFE confirmed against source is `explicit`: the reference is in the code. One RFE only reported stays
 * `inferred`, as before. A payload without a verdict, from an older RFE, is mapped exactly as before.
 */
export function toImpactCaller(node: RfeNodeItem): ImpactCallerSummary {
  const base = toSymbolSummary(node);
  if (node.verification !== 'confirmed' && node.verification !== 'unverified') {
    return { ...base, confidence: 'inferred' };
  }
  const confirmed = node.verification === 'confirmed';
  return {
    ...base,
    confidence: confirmed ? 'explicit' : 'inferred',
    verification: node.verification,
    ...(node.relation ? { relation: node.relation } : {}),
    ...(node.lines && node.lines.length > 0 ? { lines: node.lines } : {}),
  };
}

const VERIFICATION_STATUSES: readonly CallerVerificationStatus[] = [
  'ok',
  'unavailable',
  'failed',
  'skipped',
];

export function toCallerVerification(item: RfeVerificationItem): CallerVerificationSummary {
  const known = (VERIFICATION_STATUSES as readonly string[]).includes(item.status);
  return {
    status: known ? (item.status as CallerVerificationStatus) : 'failed',
    ...(item.reason
      ? { reason: item.reason }
      : known
        ? {}
        : { reason: `unrecognised verification status: ${item.status}` }),
    confirmed: item.confirmed,
    unverified: item.unverified,
    addedFromSource: item.addedFromSource,
    limitations: [...item.limitations],
  };
}

export function toEvidence(item: RfeEvidenceItem): CodeEvidence {
  return {
    provider: item.provider,
    kind: item.kind,
    ...(item.file ? { file: item.file } : {}),
    description: item.description,
  };
}

const RAILS_CLASS_FILE = /^app\/(models|services|controllers|jobs|policies|mailers)\/(.+)\.rb$/;

/** Rails names a file's class after its path: app/services/billing/invoice_service.rb is Billing::InvoiceService. */
export function railsClassAnchors(files: readonly string[]): string[] {
  const names = files.flatMap((file) => {
    const match = RAILS_CLASS_FILE.exec(file.replace(/\\/g, '/'));
    if (!match?.[2]) return [];
    return [match[2].split('/').map(camelSegment).join('::')];
  });
  return [...new Set(names)];
}

function camelSegment(segment: string): string {
  return segment
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

const isFileLevel = (n: RfeNodeItem): boolean =>
  n.kind === 'file' || n.id.startsWith('source-reference:');

/**
 * One entry per caller. A node listed as direct is not repeated as transitive, and a file-level entry is folded into
 * the symbol defined in the same file, which keeps the source check's verdict when it is the stronger one.
 */
export function dedupeCallers(
  direct: readonly RfeNodeItem[],
  transitive: readonly RfeNodeItem[],
): { direct: RfeNodeItem[]; transitive: RfeNodeItem[] } {
  const all = [...direct, ...transitive];
  const symbolByFile = new Map<string, RfeNodeItem>();
  for (const n of all)
    if (n.file && !isFileLevel(n) && !symbolByFile.has(n.file)) symbolByFile.set(n.file, n);
  const fileLevelByFile = new Map<string, RfeNodeItem>();
  for (const n of all) {
    if (!n.file || !isFileLevel(n)) continue;
    const held = fileLevelByFile.get(n.file);
    // The source-checked entry carries the verdict, so it represents the file over a plain file node.
    if (!held || (!held.id.startsWith('source-reference:') && n.id.startsWith('source-reference:')))
      fileLevelByFile.set(n.file, n);
  }

  const fold = (n: RfeNodeItem): RfeNodeItem | null => {
    if (!n.file) return n;
    if (isFileLevel(n)) {
      const shadowedBySymbol = symbolByFile.has(n.file);
      const shadowedBySourceCheck =
        !n.id.startsWith('source-reference:') && fileLevelByFile.get(n.file)?.id !== n.id;
      return shadowedBySymbol || shadowedBySourceCheck ? null : n;
    }
    const verdict = fileLevelByFile.get(n.file);
    if (verdict?.verification !== 'confirmed' || n.verification === 'confirmed') return n;
    return {
      ...n,
      verification: 'confirmed',
      ...(verdict.relation ? { relation: verdict.relation } : {}),
      ...(verdict.lines ? { lines: verdict.lines } : {}),
    };
  };
  const unique = (list: readonly RfeNodeItem[], taken: Set<string>): RfeNodeItem[] =>
    list.flatMap((n) => {
      const kept = fold(n);
      if (!kept || taken.has(kept.id)) return [];
      taken.add(kept.id);
      return [kept];
    });
  const seen = new Set<string>();
  return { direct: unique(direct, seen), transitive: unique(transitive, seen) };
}

/** The union of several changed-impact answers, one per query, keeping each node once. */
export function mergeNodeLists(lists: readonly RfeNodeItem[][]): RfeNodeItem[] {
  const seen = new Map<string, RfeNodeItem>();
  for (const list of lists)
    for (const node of list) if (!seen.has(node.id)) seen.set(node.id, node);
  return [...seen.values()];
}
