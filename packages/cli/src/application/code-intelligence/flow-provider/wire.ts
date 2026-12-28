// packages/cli/src/application/code-intelligence/flow-provider/wire.ts
//
// Wire shapes of the read payloads. Types only, so the split provider modules can name them
// without importing the mapping module.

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
  /** Set on a caller that the source check added. Older releases show it only in the id. */
  readonly addedFromSource?: boolean;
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
