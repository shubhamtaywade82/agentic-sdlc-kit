import { describe, expect, it } from 'vitest';
import { StackPackManifestSchema } from './manifest.js';

const base = {
  schemaVersion: 1,
  id: 'node-typescript',
  name: 'Node TypeScript',
  description: 'd',
  version: '1.0.0',
  stacks: ['node-typescript'],
  kitCompatibility: '>=0.9.0',
};

describe('StackPackManifestSchema ruleSets', () => {
  it('accepts typed rule set references inside the pack', () => {
    const res = StackPackManifestSchema.safeParse({
      ...base,
      ruleSets: [{ id: 'node-core', path: 'rules/node-core.yml' }],
    });
    expect(res.success).toBe(true);
  });

  it.each(['../outside.yml', '/abs/rules.yml', 'C:/rules.yml', 'rules\\..\\x.yml'])(
    'rejects an unsafe rule set path %p',
    (path) => {
      expect(StackPackManifestSchema.safeParse({ ...base, ruleSets: [{ id: 'x', path }] }).success).toBe(false);
    },
  );

  it('rejects a non-kebab rule set id', () => {
    expect(
      StackPackManifestSchema.safeParse({ ...base, ruleSets: [{ id: 'Node_Core', path: 'r.yml' }] }).success,
    ).toBe(false);
  });

  it('accepts an empty legacy policies field', () => {
    expect(StackPackManifestSchema.safeParse({ ...base, policies: [] }).success).toBe(true);
  });

  it('rejects a non-empty legacy policies field with a migration message', () => {
    const res = StackPackManifestSchema.safeParse({ ...base, policies: ['always use services'] });
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error.issues[0]?.message).toMatch(/replaced by ruleSets/);
  });
});
