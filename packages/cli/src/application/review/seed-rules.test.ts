import { promises as fs } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseRuleDocument } from '@agentic-sdlc-kit/core';

const EXPECTED_IDS = [
  'RAILS-SEC-001',
  'RAILS-SEC-002',
  'RAILS-SEC-003',
  'RAILS-SEC-004',
  'RAILS-SEC-005',
  'RAILS-AUTHZ-001',
  'RAILS-DB-001',
  'RAILS-AR-001',
];

describe('Ruby/Rails constitution seed rules', () => {
  it('validates all shipped seed rules against EngineeringRuleSchema', async () => {
    const dir = path.resolve(process.cwd(), '../../templates/constitution/ruby-rails');
    const entries = (await fs.readdir(dir)).filter((f) => f.endsWith('.yml')).sort();
    expect(entries.map((f) => f.replace(/\.yml$/, ''))).toEqual([...EXPECTED_IDS].sort());

    for (const file of entries) {
      const yaml = await fs.readFile(path.join(dir, file), 'utf8');
      const parsed = parseRuleDocument(yaml, file);
      expect(parsed.ok, `${file} failed validation: ${parsed.ok ? '' : parsed.error.message}`).toBe(true);
    }
  });
});
