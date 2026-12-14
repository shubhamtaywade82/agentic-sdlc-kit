// scripts/validate-ecosystem-registry/status.ts
// Enumerated status fields, boolean flags, evidence links and confidence.

import {
  ALLOWED_ADOPTION,
  ALLOWED_CONFIDENCE,
  ALLOWED_INTEGRATION,
  ALLOWED_RELEASE_AUTHORITY,
  isString,
  oneOf,
} from './primitives.js';
import type { Fail } from './types.js';

/** releaseAuthority, adoptionStatus, audit, visibility, archived and integrationStatus. */
export function checkStatuses(label: string, r: Record<string, unknown>, fail: Fail): void {
  if (!oneOf(ALLOWED_RELEASE_AUTHORITY, r.releaseAuthority)) {
    fail(`${label}: releaseAuthority must be one of ${ALLOWED_RELEASE_AUTHORITY.join('|')}`);
  }
  if (r.releaseAuthorityStatus !== undefined && !oneOf(ALLOWED_INTEGRATION, r.releaseAuthorityStatus)) {
    fail(`${label}: releaseAuthorityStatus must be one of ${ALLOWED_INTEGRATION.join('|')}`);
  }
  if (!oneOf(ALLOWED_ADOPTION, r.adoptionStatus)) {
    fail(`${label}: adoptionStatus must be one of ${ALLOWED_ADOPTION.join('|')}`);
  }
  if (typeof r.audit !== 'boolean') fail(`${label}: audit must be a boolean`);
  if (r.visibility !== 'public' && r.visibility !== 'private') {
    fail(`${label}: visibility must be public or private`);
  }
  if (typeof r.archived !== 'boolean') fail(`${label}: archived must be a boolean`);
  if (!oneOf(ALLOWED_INTEGRATION, r.integrationStatus)) {
    fail(`${label}: integrationStatus must be one of ${ALLOWED_INTEGRATION.join('|')}`);
  }
}

/** evidence URLs, the audited-needs-evidence rule and the confidence grade. */
export function checkEvidence(label: string, r: Record<string, unknown>, fail: Fail): void {
  if (!Array.isArray(r.evidence)) {
    fail(`${label}: evidence must be an array of https URLs`);
  } else {
    (r.evidence as unknown[]).forEach((u) => {
      if (!isString(u) || !String(u).startsWith('https://')) {
        fail(`${label}: evidence entries must be https URLs`);
      }
    });
  }
  if (r.audit === true && Array.isArray(r.evidence) && r.evidence.length === 0) {
    fail(`${label}: audited repositories must carry at least one evidence link`);
  }
  if (!oneOf(ALLOWED_CONFIDENCE, r.confidence)) {
    fail(`${label}: confidence must be one of ${ALLOWED_CONFIDENCE.join('|')}`);
  }
}
