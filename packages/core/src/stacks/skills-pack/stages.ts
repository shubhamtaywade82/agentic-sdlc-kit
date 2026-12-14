/** SDLC stages `kit skills recommend` can map to concrete skills. */
export const WORKFLOW_STAGES = [
  'requirements',
  'spec',
  'plan',
  'develop',
  'tdd',
  'verify',
  'review',
  'fix',
  'refactor',
  'release',
] as const;

export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];
