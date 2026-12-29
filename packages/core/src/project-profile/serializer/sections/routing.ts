// packages/core/src/project-profile/serializer/sections/routing.ts
//
// `routing:` block (issue #48, ADR-0054): five optional keys, all scalars.
//   routing:
//     mode: measured
//     defaultModel: some-model
//     defaultEffort: medium
//     costCeilingUnits: 10
//     minSamples: 30
// Each value is checked here against the contract's own rule, so a bad value is reported with its line.

import {
  RoutingEffortSchema,
  RoutingModelSchema,
  RoutingModeSchema,
  type ProjectProfile,
} from '@agentic-sdlc-kit/contracts';
import { unquote } from '../../yaml-scalars.js';
import { ProfileParseError, scanBlock, type SectionLine } from '../shared.js';

type Routing = NonNullable<ProjectProfile['routing']>;

const KEY_VALUE = /^([A-Za-z]\w*):\s*(.*)$/;
const DECIMAL = /^\d+(\.\d+)?$/;
const INTEGER = /^\d+$/;

export function parseRoutingSection(lines: readonly SectionLine[]): { routing: Routing; next: number } {
  const { items, next } = scanBlock(lines);
  const routing: Routing = {};
  for (const { line, lineNo, indent } of items) {
    const kv = KEY_VALUE.exec(line);
    if (!kv || indent !== 2) {
      throw new ProfileParseError(`line ${lineNo}: unsupported key under routing: (got "${line}")`);
    }
    assignKey(routing, kv[1]!, unquote((kv[2] ?? '').trim()), lineNo);
  }
  return { routing, next };
}

function assignKey(routing: Routing, key: string, value: string, lineNo: number): void {
  switch (key) {
    case 'mode':
      routing.mode = checked(RoutingModeSchema.safeParse(value), key, value, lineNo);
      return;
    case 'defaultModel':
      routing.defaultModel = checked(RoutingModelSchema.safeParse(value), key, value, lineNo);
      return;
    case 'defaultEffort':
      routing.defaultEffort = checked(RoutingEffortSchema.safeParse(value), key, value, lineNo);
      return;
    case 'costCeilingUnits':
      routing.costCeilingUnits = positiveNumber(key, value, lineNo);
      return;
    case 'minSamples':
      routing.minSamples = atLeastOneInteger(key, value, lineNo);
      return;
    default:
      throw new ProfileParseError(`line ${lineNo}: unsupported key under routing: "${key}"`);
  }
}

function checked<T>(
  result: { success: true; data: T } | { success: false },
  key: string,
  value: string,
  lineNo: number,
): T {
  if (result.success) return result.data;
  throw new ProfileParseError(`line ${lineNo}: ${key} has an unsupported value "${value}"`);
}

function positiveNumber(key: string, value: string, lineNo: number): number {
  const n = DECIMAL.test(value) ? Number(value) : Number.NaN;
  if (!(n > 0)) throw new ProfileParseError(`line ${lineNo}: ${key} must be a positive number, got "${value}"`);
  return n;
}

function atLeastOneInteger(key: string, value: string, lineNo: number): number {
  const n = INTEGER.test(value) ? Number(value) : Number.NaN;
  if (!(n >= 1)) throw new ProfileParseError(`line ${lineNo}: ${key} must be an integer of at least 1, got "${value}"`);
  return n;
}
