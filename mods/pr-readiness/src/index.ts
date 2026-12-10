/**
 * @agentic-mods/pr-readiness — [NOT YET ENFORCED — scaffold] Aggregates scope compliance, evidence freshness, review findings and unexplained files into a merge decision; generates PR descriptions that never claim unverified checks.
 */
// Scaffold stand-in for the mod-sdk `defineMod` helper (see docs/mods/MOD_DEVELOPMENT.md).
// TODO(marketplace-m2): replace with `import { defineMod } from "@agentic-sdlc-kit/mod-sdk"`
// once the SDK exports the shared helper.
interface ModCapabilities {
  hooks: string[];
  apiAccess: string[];
  networkAccess: boolean;
  processExecution: boolean;
  modifiesToolCalls: boolean;
}

interface ModRuntime {
  /** Reserved for the mod-sdk runtime surface (state, ui, events). */
  readonly modId?: string;
}

interface ModDefinition {
  id: string;
  capabilities: ModCapabilities;
  register(runtime: ModRuntime): void;
}

function defineMod(definition: ModDefinition): ModDefinition {
  return definition;
}

export type Readiness = "READY" | "NOT_READY" | "BLOCKED" | "UNKNOWN";
export interface ReadinessReport { readiness: Readiness; blockers: string[]; warnings: string[]; }

export default defineMod({
  id: "pr-readiness",
  capabilities: {
    hooks: ["turn.complete"],
    apiAccess: ["ui.render", "state.get", "state.set"],
    networkAccess: false,
    processExecution: false,
    modifiesToolCalls: true,
  },
  register(runtime) {
    // Next milestone: wire events to agentic-sdlc-kit via @agentic-mods/sdlc-bridge.
    void runtime;
  },
});
