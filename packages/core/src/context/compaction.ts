export interface CompactableContext {
  readonly contract: {
    readonly id: string;
    readonly acceptanceCriteria: readonly string[];
  };
  readonly state: {
    readonly phase: string;
    readonly outstandingWork: readonly string[];
  };
  readonly boundaries: {
    readonly modifiedFiles: readonly string[];
    readonly approvedPaths: readonly string[];
  };
  readonly evidenceRefs: readonly string[];
  readonly notes?: readonly string[];
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Invariants from SPEC §11.2: these fields must survive compaction unchanged. */
export function compactionViolations(before: CompactableContext, after: CompactableContext): string[] {
  const v: string[] = [];
  if (after.contract.id !== before.contract.id) v.push("contract.id changed");
  if (!sameStringArray(after.contract.acceptanceCriteria, before.contract.acceptanceCriteria)) {
    v.push("contract.acceptanceCriteria changed");
  }
  if (after.state.phase !== before.state.phase) v.push("state.phase changed");
  if (!sameStringArray(after.state.outstandingWork, before.state.outstandingWork)) v.push("state.outstandingWork changed");
  if (!sameStringArray(after.boundaries.modifiedFiles, before.boundaries.modifiedFiles)) v.push("boundaries.modifiedFiles changed");
  if (!sameStringArray(after.boundaries.approvedPaths, before.boundaries.approvedPaths)) v.push("boundaries.approvedPaths changed");
  if (!sameStringArray(after.evidenceRefs, before.evidenceRefs)) v.push("evidenceRefs changed");
  return v;
}

/** Drops only non-invariant notes; never rewrites the contract/state/boundaries/evidence. */
export function compactContext(input: CompactableContext, maxNotes = 0): CompactableContext {
  return {
    contract: { id: input.contract.id, acceptanceCriteria: [...input.contract.acceptanceCriteria] },
    state: { phase: input.state.phase, outstandingWork: [...input.state.outstandingWork] },
    boundaries: { modifiedFiles: [...input.boundaries.modifiedFiles], approvedPaths: [...input.boundaries.approvedPaths] },
    evidenceRefs: [...input.evidenceRefs],
    notes: (input.notes ?? []).slice(0, Math.max(0, maxNotes)),
  };
}
