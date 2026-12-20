// packages/core/src/work/capabilities.ts
//
// Capability resolution for a route (ADR-0052): which pack skills, Kit
// commands and ecosystem components apply to this kind of work on this
// stack. Deterministic ranking over manifest data; the minimum useful set
// (at most MAX_SKILLS skills), never every skill a pack ships. A capability
// that is known but not installed is listed as unavailable, never dropped.

export { MAX_SKILLS, packServes, servingPacks } from './capabilities/pack-match.js';
export { selectSkills } from './capabilities/select.js';
export { platformCapabilities } from './capabilities/platform.js';
