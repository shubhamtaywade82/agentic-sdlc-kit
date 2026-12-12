// packages/core/src/packs/index.ts
//
// The public pack-loader path (ADR-0045): the same loader first-party and external packs go
// through. Everything here was already pure and tested inside this directory; the barrel only
// exports it so the CLI (and eventually `kit init`) can consume the path. Admission, the
// ratcheted manifest contract, symlink refusal and bounded reads are unchanged — this file adds
// no behavior, only visibility.

export {
  loadPackDirectory,
  readPackDirectory,
  MAX_MANIFEST_BYTES,
  type PackDirectoryRead,
} from './read-pack-dir.js';
export { loadPackSet, type PackSetResult } from './load.js';
export type {
  LoadedPack,
  PackDiagnostic,
  PackRefusal,
  PackSource,
} from './pack-model.js';
export {
  createRepoView,
  holds,
  type RepoView,
} from './evidence.js';
export { resolvePacks, type ResolvedPacks } from './resolve.js';
export { matchesKitRange, type RangeMatch } from './version-range.js';
