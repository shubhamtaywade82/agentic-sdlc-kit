// packages/core/src/work/recipes/maintenance-and-operations.ts
//
// Recipes for maintenance and operations, cleanup through chore.

import type { MaintenanceKind, WorkRecipe } from './shared.js';
import { READ_ONLY } from './shared.js';

export const MAINTENANCE_AND_OPERATIONS: Readonly<Record<MaintenanceKind, WorkRecipe>> = {
  cleanup: {
    verification: 'existing-checks',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Confirm what is unused or redundant with search and references, not by name alone.',
      'Remove or simplify in a focused diff.',
      'Run the existing checks.',
    ],
    advisories: ['Keep unrelated formatting out of the diff.'],
  },
  optimize: {
    verification: 'benchmark-compare',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Measure a baseline with a reproducible command.',
      'Profile to find where the time or memory goes.',
      'Change the hot spot, measure again and report before and after.',
      'Run the tests: faster must not mean different.',
    ],
    advisories: ['No optimization without a measurement.'],
  },
  upgrade: {
    verification: 'existing-checks',
    maturity: 'production-candidate',
    ceiling: 'R2',
    governedRun: null,
    steps: [
      'Read the changelog and deprecations between the current and target versions.',
      'Upgrade in the smallest steps the ecosystem allows.',
      'Fix breakages and deprecation warnings; run the full suite after each step.',
    ],
    advisories: ['Dependency changes are R2: the policy may ask before installing.'],
  },
  migrate: {
    verification: 'characterization',
    maturity: 'production-candidate',
    ceiling: 'R2',
    governedRun: null,
    steps: [
      'Pin the current behaviour that the migration must keep.',
      'Plan incremental, reversible steps with a rollback for each.',
      'Migrate step by step, verifying compatibility after each.',
    ],
    advisories: ['Schema and data migrations are R2; destructive data operations need approval.'],
  },
  'test-improve': {
    verification: 'existing-checks',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Find the untested or flaky behaviour and why it matters.',
      'Write tests that fail when that behaviour breaks; fix flakiness at its cause.',
      'Run the suite repeatedly for flaky tests to show stability.',
    ],
    advisories: ['A test that cannot fail is not evidence.'],
  },
  document: {
    verification: 'docs-check',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Read the code the documentation describes; document what it does, not what it should do.',
      'Write or update the document in the repository’s existing style.',
      'Check links, commands and examples against the source.',
    ],
    advisories: ['Documentation changes need no TDD cycle.'],
  },
  review: {
    verification: 'evidence-citations',
    maturity: 'exploratory',
    ceiling: 'R0',
    governedRun: null,
    steps: [
      'Read the change and the issue or spec it claims to address.',
      'Check correctness, tests, security and the repository’s standards.',
      'Report findings with file:line and severity; separate blocking from optional.',
    ],
    advisories: [READ_ONLY, 'For an evidence-gated review: kit review start.'],
  },
  'ci-fix': {
    verification: 'ci-green',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Read the failing job log and reproduce the failing step locally.',
      'Classify it: code, test, flake, environment or configuration.',
      'Fix the cause and confirm the same step passes.',
    ],
    advisories: ['Never skip or disable a test to get green.'],
  },
  release: {
    verification: 'ci-green',
    maturity: 'production',
    ceiling: 'R3',
    governedRun: null,
    steps: [
      'Confirm CI is green on the release commit and the changelog is current.',
      'Prepare the version and release notes.',
      'Hand the publish or tag step to a human, or to the release authority with approval.',
    ],
    advisories: ['Release and publish are R3: they need fresh passing evidence and approval.'],
  },
  incident: {
    verification: 'evidence-citations',
    maturity: 'production',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Assess impact and severity from the symptoms reported.',
      'Collect logs, metrics and recent deploys; correlate them with the symptom.',
      'Propose containment; any production action needs a human decision.',
      'Record the timeline; follow up the root cause with the fix recipe.',
    ],
    advisories: ['Restore service first; no feature-development ceremony during an incident.'],
  },
  chore: {
    verification: 'existing-checks',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Make the configuration or tooling change in the repository’s existing conventions.',
      'Run the checks the change can affect.',
    ],
    advisories: ['Configuration changes need no TDD cycle.'],
  },
};
