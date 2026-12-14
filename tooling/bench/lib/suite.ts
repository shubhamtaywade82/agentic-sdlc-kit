// tooling/bench/lib/suite.ts
//
// Suite schema, loader, and validation for the self-hosted regression
// benchmark (ADR-0023). Suites are declarative YAML pinned in the
// repository like a lockfile: adding or editing a task is a reviewed
// change, and the `version` field is the pin.
//
// Fail-closed rules (a suite that loads half-way is worse than one that
// refuses to load):
//   - unknown keys are hard errors (typo'd settings are visible now, not
//     silently defaulted at run time);
//   - task ids, workflows, and stacks are validated here;
//   - the driver declared in the suite must be one the harness supports.
//
// Implementation lives in lib/suite/ (types, check, yaml, task, parse, load).
// This file keeps the public surface.

export {
  STACKS_WITH_TEMPLATES,
  SuiteError,
  WORKFLOWS,
  type BenchStack,
  type BenchSuite,
  type BenchTaskDef,
  type BenchWorkflow,
  type ModelConfig,
} from './suite/types.js';
export { parseYamlSubset } from './suite/yaml.js';
export { parseSuite } from './suite/parse.js';
export { loadSuite } from './suite/load.js';
