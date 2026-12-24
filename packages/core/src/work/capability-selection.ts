// packages/core/src/work/capability-selection.ts
//
// Universal work orchestration — granular capability selection (D5-SKP-01).

import type {
  CapabilitySelection,
  CapabilitySelectionSet,
} from '@agentic-sdlc-kit/contracts';
import { capabilitySelectionSetSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface AvailableCapability {
  readonly id: string;
  readonly stack: string;
  readonly pack: string;
  readonly persona?: boolean;
}

export interface SelectCapabilitiesInput {
  readonly componentId: string;
  readonly componentStacks: readonly string[];
  readonly availableCapabilities: readonly AvailableCapability[];
  readonly excludedPacks?: readonly string[];
}

export function selectCapabilitiesForComponent(input: SelectCapabilitiesInput): CapabilitySelection {
  const excludedPacks = new Set(input.excludedPacks ?? []);
  const selected: string[] = [];
  const excluded: string[] = [];
  const limitations: string[] = [];

  for (const cap of input.availableCapabilities) {
    if (excludedPacks.has(cap.pack)) {
      excluded.push(cap.id);
      continue;
    }
    if (cap.persona) {
      // advisory only: never selected as a domain capability
      excluded.push(cap.id);
      limitations.push(`${cap.id} is persona-only and advisory; not selected as a domain capability`);
      continue;
    }
    if (input.componentStacks.includes(cap.stack)) {
      selected.push(cap.id);
    } else {
      excluded.push(cap.id);
    }
  }

  return {
    componentId: input.componentId,
    selected,
    excluded,
    rationale: `Selected ${selected.length} capabilities for stacks [${input.componentStacks.join(', ')}]`,
    personaAdvisory: true,
    limitations,
  };
}

export interface BuildSelectionSetInput {
  readonly selections: readonly CapabilitySelection[];
  readonly limitations?: readonly string[];
}

export function buildCapabilitySelectionSet(input: BuildSelectionSetInput): Result<CapabilitySelectionSet> {
  const candidate = {
    schemaVersion: 1 as const,
    selections: [...input.selections],
    limitations: [...(input.limitations ?? [])],
  };
  const parsed = capabilitySelectionSetSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`capability selection set invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
