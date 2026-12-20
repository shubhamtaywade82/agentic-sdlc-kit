// packages/core/src/work/recipes/inquiry-and-change.ts
//
// Recipes for inquiry and change, explore through refactor.

import type { InquiryKind, WorkRecipe } from './shared.js';
import { ADOPT, READ_ONLY } from './shared.js';

export const INQUIRY_AND_CHANGE: Readonly<Record<InquiryKind, WorkRecipe>> = {
  explore: {
    verification: 'evidence-citations',
    maturity: 'exploratory',
    ceiling: 'R0',
    governedRun: null,
    steps: [
      'Map the repository: manifests, entry points, routes, top-level modules, tests.',
      'Trace the area asked about with code intelligence where available; otherwise search.',
      'Answer with file:line citations and name what you could not see.',
    ],
    advisories: [READ_ONLY],
  },
  explain: {
    verification: 'evidence-citations',
    maturity: 'exploratory',
    ceiling: 'R0',
    governedRun: null,
    steps: [
      'Find the entry point of the behaviour asked about.',
      'Trace the execution path through its collaborators and configuration.',
      'Explain with file:line citations; separate what the code shows from what you infer.',
    ],
    advisories: [READ_ONLY],
  },
  research: {
    verification: 'evidence-citations',
    maturity: 'exploratory',
    ceiling: 'R0',
    governedRun: null,
    steps: [
      'State the question and the criteria that decide it.',
      'Gather evidence from this repository, its dependencies and their documentation.',
      'Compare the options against the criteria in a table.',
      'Recommend one, with confidence and the unknowns that could change the answer.',
    ],
    advisories: [READ_ONLY, 'Cite sources; mark anything unverified.'],
  },
  spike: {
    verification: 'smoke',
    maturity: 'experimental',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Write the hypothesis and its success and failure criteria before any code.',
      'Isolate the experiment (a branch, worktree or scratch directory) and time-box it.',
      'Run it and record measurements and observations.',
      'Recommend: proceed, change direction or stop. Label every artifact experimental.',
    ],
    advisories: ['Experimental code is not production code: no TDD cycle is required.'],
  },
  poc: {
    verification: 'smoke',
    maturity: 'experimental',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Name the one thing the proof of concept must demonstrate.',
      'Build the thinnest end-to-end path that demonstrates it, isolated from production code.',
      'Show it running (command and output) and list what a production version still needs.',
    ],
    advisories: [
      'A POC is complete when it demonstrates its claim, not when it is production-ready.',
    ],
  },
  design: {
    verification: 'plan-validation',
    maturity: 'validated',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Inspect the current architecture and conventions the design must fit.',
      'Write the problem, constraints and at least two options with trade-offs.',
      'Record the decision as an ADR or design note; for implementation, a plan `kit validate-plan` accepts.',
    ],
    advisories: ['Prefer the smallest design that meets the constraints.'],
  },
  'architecture-review': {
    verification: 'evidence-citations',
    maturity: 'exploratory',
    ceiling: 'R0',
    governedRun: null,
    steps: [
      'Derive the actual structure from code: module boundaries, dependency direction, data ownership.',
      'Compare it with the documented architecture and ADRs.',
      'Report coupling, duplication and risk hot spots with citations, ranked by impact.',
      'Recommend incremental improvements; implement only when asked.',
    ],
    advisories: [READ_ONLY],
  },
  feature: {
    verification: 'red-green-refactor',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: 'feature',
    steps: [
      'Agree observable acceptance criteria (kit elicit for a large feature).',
      'Inspect the code the feature touches and follow its conventions.',
      'Build it in vertical slices: failing test, passing code, refactor.',
      'Run the profile checks and review the diff before claiming completion.',
    ],
    advisories: [
      'For a governed run: kit feature <id> start, then kit next.',
      'Outside a governed run TDD is recommended, not enforced.',
    ],
  },
  extend: {
    verification: 'red-green-refactor',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      ADOPT,
      'Read the existing implementation, its tests and recent commits to learn what is already done.',
      'Pin current behaviour where tests are missing, then add the new behaviour test-first.',
      'Run the affected tests and the profile checks.',
    ],
    advisories: ['Extend the existing design; do not restart it.'],
  },
  fix: {
    verification: 'regression-test',
    maturity: 'production-candidate',
    ceiling: 'R1',
    governedRun: 'fix',
    steps: [
      'Capture expected and actual behaviour.',
      'Reproduce with a test that fails for the reported reason.',
      'Make the smallest correction; the test passes and the suite stays green.',
    ],
    advisories: ['For a governed run: kit fix <issue-id> start, then kit next.'],
  },
  debug: {
    verification: 'evidence-citations',
    maturity: 'exploratory',
    ceiling: 'R1',
    governedRun: null,
    steps: [
      'Reproduce the symptom and record the exact command and output.',
      'Narrow it: bisect inputs, commits or code paths; add temporary instrumentation if needed.',
      'Name the root cause with evidence. A correction then follows the fix recipe.',
    ],
    advisories: ['Remove temporary instrumentation before finishing.'],
  },
  refactor: {
    verification: 'characterization',
    maturity: 'production-candidate',
    ceiling: 'R2',
    governedRun: null,
    steps: [
      'Name the structural goal and the behaviour that must not change.',
      'Find callers; add characterization tests where behaviour is not pinned.',
      'Change structure in small steps, running the tests after each.',
      'Compare before and after: same behaviour, simpler structure.',
    ],
    advisories: [
      'No behaviour change unless explicitly asked; never combine one with a refactor silently.',
    ],
  },
};
