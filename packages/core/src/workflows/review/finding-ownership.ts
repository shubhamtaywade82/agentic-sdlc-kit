// packages/core/src/workflows/review/finding-ownership.ts
//
// Who sets a finding's disposition. Dispositions are recorded only by resolve (an agent's fix,
// a human's waiver) and promoted only by finalization (a fix verified by a later collection on
// changed content). Collection and analysis input may add findings and refresh their content,
// but it never sets, replaces or clears a disposition or the evidence behind it.

import { Errors, type Result, type ReviewFinding } from '@agentic-sdlc-kit/contracts';

/**
 * Structural ids are positional within each collection, so the same condition can come back under a
 * new id. A condition is keyed by its rule and path; a finding without a rule is keyed by its id.
 */
function conditionKey(f: ReviewFinding): string {
  return f.ruleId === undefined ? `id:${f.id}` : `rule:${f.ruleId}|${f.location.path}`;
}

function findRecorded(recorded: readonly ReviewFinding[], f: ReviewFinding): ReviewFinding | undefined {
  return recorded.find((r) => r.id === f.id) ?? recorded.find((r) => conditionKey(r) === conditionKey(f));
}

/**
 * A pending fix whose condition the same finding detects again, on content that changed, was not a
 * fix: it reopens. Only a collection that no longer detects the condition can verify it.
 */
function reopened(incoming: ReviewFinding): ReviewFinding {
  const content: ReviewFinding = { ...incoming, disposition: 'open' };
  delete content.fixedAtFingerprint;
  delete content.waiverReason;
  delete content.waivedBy;
  return content;
}

function withRecordedDisposition(incoming: ReviewFinding, recorded: ReviewFinding): ReviewFinding {
  const content: ReviewFinding = { ...incoming, disposition: recorded.disposition };
  delete content.waiverReason;
  delete content.waivedBy;
  delete content.fixedAtFingerprint;
  if (recorded.waiverReason !== undefined) content.waiverReason = recorded.waiverReason;
  if (recorded.waivedBy !== undefined) content.waivedBy = recorded.waivedBy;
  if (recorded.fixedAtFingerprint !== undefined) content.fixedAtFingerprint = recorded.fixedAtFingerprint;
  return content;
}

/**
 * Merges incoming findings into the recorded ones. A recorded finding keeps its disposition and
 * its waiver evidence; only its content is refreshed. A pending fix that is detected again reopens.
 * A finding not yet recorded must arrive open: a waiver or a fix can only be recorded through resolve.
 */
export function mergeFindingsOwned(
  existing: readonly ReviewFinding[],
  incoming: readonly ReviewFinding[],
): Result<ReviewFinding[]> {
  const byId = new Map(existing.map((f) => [f.id, f] as const));
  for (const f of incoming) {
    const recorded = findRecorded([...byId.values()], f);
    if (recorded) {
      const next =
        recorded.disposition === 'fixed-pending-verify' ? reopened(f) : withRecordedDisposition(f, recorded);
      byId.set(recorded.id, { ...next, id: recorded.id });
      continue;
    }
    if (f.disposition !== 'open') {
      return {
        ok: false,
        error: Errors.contractInvalid(
          `finding ${f.id} arrives as '${f.disposition}': disposition is set by resolve, not by analysis`,
        ),
      };
    }
    byId.set(f.id, f);
  }
  return { ok: true, value: [...byId.values()] };
}

/** Fixes recorded against the reviewed content: no collection has yet recorded different content. */
export function unverifiedFixes(
  findings: readonly ReviewFinding[],
  reviewedFingerprint: string,
): ReviewFinding[] {
  return findings.filter(
    (f) => f.disposition === 'fixed-pending-verify' && f.fixedAtFingerprint === reviewedFingerprint,
  );
}

/** Promotes a pending fix to `fixed` once the reviewed content differs from the content it was fixed against. */
export function promoteVerifiedFixes(
  findings: readonly ReviewFinding[],
  reviewedFingerprint: string,
): ReviewFinding[] {
  return findings.map((f): ReviewFinding =>
    f.disposition === 'fixed-pending-verify' && f.fixedAtFingerprint !== reviewedFingerprint
      ? { ...f, disposition: 'fixed' }
      : f,
  );
}
