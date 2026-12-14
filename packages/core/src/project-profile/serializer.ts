// packages/core/src/project-profile/serializer.ts
//
// Deterministic YAML serializer and parser for ProjectProfile (.ai-kit/project.yml).
// Generates and parses clean YAML without external dependencies.
//
// Parser contract (strict, no silent drops):
//   - Accepts the serializer's own output (block style, single-quoted flow
//     arrays) AND the common hand-written variants: double-quoted JSON
//     arrays, unquoted plain scalars, and flow-style category values
//     (`test: ['node', '--test']`).
//   - Anything that looks like a command entry but cannot be parsed is a
//     HARD ERROR with the line number — never silently dropped. (A dropped
//     command silently turns `kit verify` into BLOCKED with zero checks.)
//
// This file is the public barrel. Implementation lives in ./serializer/.

export { serializeProfileToYaml, serializeProfileYaml } from './serializer/serialize.js';
export { parseProfileFromYaml, parseProfileYaml } from './serializer/parse.js';
