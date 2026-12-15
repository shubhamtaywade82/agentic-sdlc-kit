// packages/core/src/autonomy/entry.ts
//
// @agentic-sdlc-kit/core/autonomy — the lightweight entry point for the Kit's
// autonomy policy engine (SPEC §12.2). Hosts that inline the engine into a
// standalone bundle (agentic-mods hooks) import this subpath instead of the
// core root, so the bundle carries only the engine and the dependency-free
// contracts vocabulary. It is the same function the core root exports; the
// decision logic lives only in decide.ts.

export { decideOperation } from './decide.js';
