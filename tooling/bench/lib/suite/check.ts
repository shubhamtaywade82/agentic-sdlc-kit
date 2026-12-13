// tooling/bench/lib/suite/check.ts
// Shared scalar validation for suite fields.

import { SuiteError } from './types.js';

/** A required string: non-empty after trimming. `where` names the field in the error. */
export function str(value: unknown, where: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new SuiteError(`${where} must be a non-empty string`);
  }
  return value;
}
