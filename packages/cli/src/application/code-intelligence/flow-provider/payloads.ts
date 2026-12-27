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
