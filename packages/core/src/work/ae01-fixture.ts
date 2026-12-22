// packages/core/src/work/ae01-fixture.ts
//
// Loader for the AE-01 fixture manifest (UEO-002). The manifest is a YAML file
// at the repository root; this module reads and validates it.

import { promises as fs } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface FixtureAssertion {
  readonly assertionId: string;
  readonly state: string;
}

export interface FixtureManifest {
  readonly fixtureId: string;
  readonly version: string;
  readonly runnable: boolean;
  readonly assertions: readonly FixtureAssertion[];
}

function isManifest(value: unknown): value is FixtureManifest {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m['fixtureId'] === 'string' &&
    m['fixtureId'].length > 0 &&
    typeof m['version'] === 'string' &&
    m['version'].length > 0 &&
    typeof m['runnable'] === 'boolean' &&
    Array.isArray(m['assertions']) &&
    m['assertions'].every(
      (a) => typeof a === 'object' && a !== null && typeof (a as Record<string, unknown>)['assertionId'] === 'string' && typeof (a as Record<string, unknown>)['state'] === 'string',
    )
  );
}

export async function loadFixtureManifest(): Promise<Result<FixtureManifest>> {
  const url = new URL('../../../../fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml', import.meta.url);
  let text: string;
  try {
    text = await fs.readFile(url, 'utf8');
  } catch {
    return { ok: false, error: Errors.contractInvalid('the fixture manifest could not be read') };
  }
  const parsed = parseYaml(text);
  if (!isManifest(parsed)) {
    return { ok: false, error: Errors.contractInvalid('the fixture manifest is invalid') };
  }
  return { ok: true, value: parsed };
}
