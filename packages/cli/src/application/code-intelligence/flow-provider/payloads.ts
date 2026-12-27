// packages/cli/src/application/code-intelligence/flow-provider/payloads.ts
//
// Payload shapes of the provider's read calls, as the external tool reports them. Types only.

import type { RfeNodeItem, RfeVerificationItem } from './wire.js';

export interface RfeHealth {
  readonly status: string;
  readonly provider: {
    readonly status: string;
    readonly version?: string;
    readonly error?: string;
  };
}

export interface RfeChangedImpactPayload {
  readonly repository: string;
  readonly revision: string;
  readonly changedFiles: string[];
  readonly matchedSymbols: RfeNodeItem[];
  readonly directCallers: RfeNodeItem[];
  readonly transitiveCallers: RfeNodeItem[];
  readonly dataDependents?: RfeNodeItem[];
  readonly relatedTests: RfeNodeItem[];
  readonly unverifiedNotes: string[];
  readonly truncated?: boolean;
  readonly textualReferences?: RfeNodeItem[];
  readonly verification?: RfeVerificationItem;
  /** Present only when the answer was read from source alone. */
  readonly scope?: string;
}

/** A changed-impact answer read from source alone. The lists it does not give are absent. */
export interface RfeSourceImpactPayload extends Omit<
  RfeChangedImpactPayload,
  'transitiveCallers' | 'dataDependents' | 'textualReferences' | 'scope'
> {
  readonly scope: 'source';
}

export interface RfeImpactPayload {
  readonly repository: string;
  readonly revision: string;
  readonly focusNodeId: string;
  readonly truncated?: boolean;
  readonly directCallers: RfeNodeItem[];
  readonly transitiveCallers: RfeNodeItem[];
  readonly dataDependents?: RfeNodeItem[];
  readonly relatedTests: RfeNodeItem[];
  readonly textualReferences?: RfeNodeItem[];
  readonly verification?: RfeVerificationItem;
}
