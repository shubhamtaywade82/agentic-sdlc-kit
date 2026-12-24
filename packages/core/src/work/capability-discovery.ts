// packages/core/src/work/capability-discovery.ts
//
// Universal work orchestration — capability discovery.
//
// Resolves which capabilities are relevant for a work request, given
// the repository stacks, work intent, and available capabilities.

import type {
  CapabilityDescriptor,
  CapabilityReference,
  WorkIntent,
} from '@agentic-sdlc-kit/contracts';
import { enforceCapability } from './capability-enforcement.js';

export interface CapabilityDiscoveryInput {
  readonly availableCapabilities: CapabilityDescriptor[];
  readonly stacks: string[];
  readonly intent: WorkIntent;
  readonly maxCapabilities?: number;
}

export interface CapabilityResolution {
  readonly selected: CapabilityReference[];
  readonly unavailable: CapabilityReference[];
  readonly limitations: string[];
}

const MAX_CAPABILITIES = 10;

/**
 * Discover and resolve capabilities relevant for a work request.
 *
 * Scoring: a capability is relevant if its intent.workKinds includes
 * the primary work kind, OR if its stack.stacks overlaps with the
 * repository stacks. Scored by: intent match (3 pts) + stack match (2 pts)
 * + availability (1 pt). Sorted descending, capped at maxCapabilities.
 */
export function discoverCapabilities(
  input: CapabilityDiscoveryInput,
): CapabilityResolution {
  const max = input.maxCapabilities ?? MAX_CAPABILITIES;
  const primaryKind = input.intent.primary.kind;

  const scored: { descriptor: CapabilityDescriptor; score: number }[] = [];
  const unavailable: CapabilityReference[] = [];
  const limitations: string[] = [];

  for (const cap of input.availableCapabilities) {
    let score = 0;
    if (cap.intent.workKinds.includes(primaryKind)) score += 3;
    if (input.intent.secondary.some((s) => cap.intent.workKinds.includes(s.kind))) score += 1;
    for (const stack of input.stacks) {
      if (cap.stack.stacks.includes(stack)) score += 2;
    }
    if (cap.available) score += 1;

    if (score > 0) {
      const enforcement = enforceCapability(cap);
      if (enforcement.ok) {
        scored.push({ descriptor: cap, score });
      } else {
        unavailable.push({
          id: cap.id,
          source: mapSource(cap.kind),
          kind: mapKind(cap.kind),
          reason: `refused: ${enforcement.reason ?? 'untrusted'}`,
          available: false,
        });
        limitations.push(`${cap.id} refused: ${enforcement.reason ?? 'untrusted'}`);
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const selected: CapabilityReference[] = [];

  for (const { descriptor: cap } of scored.slice(0, max)) {
    const ref: CapabilityReference = {
      id: cap.id,
      source: mapSource(cap.kind),
      kind: mapKind(cap.kind),
      reason: `score: ${cap.intent.workKinds.includes(primaryKind) ? 'intent' : 'stack'} match`,
      available: cap.available,
    };

    if (cap.available) {
      selected.push(ref);
    } else {
      unavailable.push(ref);
      limitations.push(`${cap.id} is known but not available`);
    }
  }

  return { selected, unavailable, limitations };
}

function mapSource(kind: string): 'skill-pack' | 'kit' | 'ecosystem' | 'mod' {
  if (kind === 'skill') return 'skill-pack';
  if (kind === 'command' || kind === 'tool') return 'kit';
  if (kind === 'mcp-server' || kind === 'code-intelligence') return 'ecosystem';
  return 'mod';
}

function mapKind(kind: string): 'skill' | 'command' | 'tool' | 'workflow' | 'agent' {
  switch (kind) {
    case 'skill':
      return 'skill';
    case 'command':
      return 'command';
    case 'agent':
      return 'agent';
    case 'workflow':
      return 'workflow';
    default:
      return 'tool';
  }
}
