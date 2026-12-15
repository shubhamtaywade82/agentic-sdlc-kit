// Context compaction invariants (SPEC §11.2, T4.3).
//
// Compaction may drop optional context, never the invariants: the task
// contract + acceptance criteria (never silently rewritten), current
// workflow state + outstanding work, modified files + approved boundaries,
// and blockers, findings and evidence references.

export const COMPACTION_INVARIANTS = [
  'task_contract',
  'acceptance_criteria',
  'workflow_state',
  'outstanding_work',
  'modified_files',
  'approved_boundaries',
  'blockers',
  'findings',
  'evidence_refs',
] as const;

export type CompactionInvariant = (typeof COMPACTION_INVARIANTS)[number];
