// packages/contracts/src/application/stage-state-ids.ts
//
// The machine-checkable twin of docs/architecture/NEMESIS_STATE_MODEL.md:
// which SPEC §6.1 states each application stage carries. Downstream
// repos render these ids; the workflow-legality tests cross-check them
// so the document cannot drift from the code.

import type { ApplicationStage } from './application-state.js';

export const APPLICATION_STAGE_STATE_IDS: Record<ApplicationStage, readonly string[]> = {
  intake: ['ST-01'],
  discovery: ['ST-02'],
  // SPECIFICATION spans the two design stages the kit already has.
  requirements: ['ST-03'],
  architecture: ['ST-03'],
  // APPROVAL is folded into the planning exit (criteria lock, ADR-0033).
  planning: ['ST-04', 'ST-05'],
  // EXECUTION spans scaffolding + implementation.
  scaffolding: ['ST-06'],
  implementation: ['ST-06'],
  verification: ['ST-07'],
  // INTEGRATION is folded into the review exit.
  review: ['ST-08', 'ST-09'],
  // RELEASE_READINESS and RELEASED both live at the release stage;
  // `complete` is the released terminal.
  release: ['ST-10', 'ST-11'],
};
