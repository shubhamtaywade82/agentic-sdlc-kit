// packages/core/src/work/recipes.ts
//
// One recipe per work kind (ADR-0052): the verification that makes a
// completion claim trustworthy for that kind, the maturity its output aims
// at, the highest risk band it expects to need, the Kit state machine it fits
// (only feature and fix have one) and its steps. Recipes are guidance: they
// add no gate. A kind without a governed run is still verified — by the
// profile named here, not by Red → Green → Refactor.

import type {
  GovernedRunKind,
  RiskBand,
  VerificationProfile,
  WorkKind,
  WorkMaturity,
} from '@agentic-sdlc-kit/contracts';

export interface WorkRecipe {
  readonly verification: VerificationProfile;
  readonly maturity: WorkMaturity;
  readonly ceiling: RiskBand;
  readonly governedRun: GovernedRunKind | null;
  readonly steps: readonly string[];
  /** Discipline worth saying out loud for this kind; never a block. */
  readonly advisories: readonly string[];
}

const READ_ONLY = 'Read-only: change no files unless the developer asks for a change.';
const ADOPT = 'Start from the current branch and working tree; keep uncommitted changes.';

export const WORK_RECIPES: Readonly<Record<WorkKind, WorkRecipe>> = {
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
