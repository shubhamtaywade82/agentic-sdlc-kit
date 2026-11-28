// packages/core/src/constitution/rule-loader.test.ts
//
// Offline tests for the ADR-0023 rule loader: parsing, schema validation,
// fail-closed behaviour, and filesystem hardening.

import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadRules, MAX_RULE_FILE_BYTES, parseRuleDocument, RULES_DIR_RELATIVE } from './rule-loader.js';

const VALID = `
schemaVersion: 1
id: ARCH-CORE-001
title: core imports only contracts
statement: packages/core may import only contracts.
rationale: ADR-0004 runtime-independent core.
scope:
  paths:
    - packages/core/src/**
status: active
mode: blocking
check:
  kind: import-boundary
  from: packages/core
  allow:
    - "@agentic-sdlc-kit/contracts"
source: human
confidence: 1
owner: architecture
`;

const withId = (id: string): string => VALID.replace('ARCH-CORE-001', id);

let root: string;
let rulesDir: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-rules-'));
  rulesDir = path.join(root, RULES_DIR_RELATIVE);
  await mkdir(rulesDir, { recursive: true });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const put = (name: string, text: string): Promise<void> => writeFile(path.join(rulesDir, name), text);

describe('parseRuleDocument', () => {
  it('parses a valid rule document', () => {
    const res = parseRuleDocument(VALID, 'a.yml');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.id).toBe('ARCH-CORE-001');
  });

  it('rejects YAML syntax errors with the file name', () => {
    const res = parseRuleDocument('id: [unclosed', 'broken.yml');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('CONTRACT_INVALID');
      expect(res.error.details?.file).toBe('broken.yml');
    }
  });

  it('rejects duplicate keys instead of silently taking the last one', () => {
    const dup = `${VALID}\nmode: shadow\n`;
    expect(parseRuleDocument(dup, 'dup.yml').ok).toBe(false);
  });

  it('rejects YAML aliases (no anchor-based expansion)', () => {
    const aliased = VALID.replace('owner: architecture', 'owner: &o architecture\nconfidence_alias: *o');
    expect(parseRuleDocument(aliased, 'alias.yml').ok).toBe(false);
  });

  it('rejects an empty document', () => {
    expect(parseRuleDocument('', 'empty.yml').ok).toBe(false);
  });

  it('rejects a schema-invalid rule and lists issue paths', () => {
    const bad = VALID.replace('mode: blocking', 'mode: blocking\nratifiedIn: abc1234').replace(
      'kind: import-boundary',
      'kind: guidance-only',
    );
    const res = parseRuleDocument(bad, 'bad.yml');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const issues = res.error.details?.issues as Array<{ path: string }>;
      expect(issues.some((i) => i.path === 'check')).toBe(true);
    }
  });

  it('rejects a file over the size cap before parsing it', () => {
    const huge = VALID + '#' + 'x'.repeat(MAX_RULE_FILE_BYTES);
    const res = parseRuleDocument(huge, 'huge.yml');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/exceeds/);
  });
});

describe('loadRules', () => {
  it('reports an absent constitution as valid and empty, not as an error', async () => {
    const empty = await mkdtemp(path.join(os.tmpdir(), 'kit-norules-'));
    try {
      const res = await loadRules(empty);
      expect(res).toEqual({ ok: true, value: { rules: [], rulesDirPresent: false } });
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });

  it('loads rules in sorted file order and ignores non-YAML files', async () => {
    await put('b.yml', withId('ARCH-CLI-002'));
    await put('a.yaml', withId('ARCH-CORE-001'));
    await put('README.md', '# not a rule');
    const res = await loadRules(root);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.rulesDirPresent).toBe(true);
      expect(res.value.rules.map((r) => r.file)).toEqual(['a.yaml', 'b.yml']);
      expect(res.value.rules.map((r) => r.rule.id)).toEqual(['ARCH-CORE-001', 'ARCH-CLI-002']);
    }
  });

  it('fails the whole load when one rule file is invalid (fail closed)', async () => {
    await put('good.yml', withId('ARCH-CORE-001'));
    await put('broken.yml', 'id: nope');
    const res = await loadRules(root);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.file).toBe('broken.yml');
  });

  it('fails on duplicate rule ids across files', async () => {
    await put('one.yml', withId('ARCH-CORE-001'));
    await put('two.yml', withId('ARCH-CORE-001'));
    const res = await loadRules(root);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.files).toEqual(['one.yml', 'two.yml']);
  });

  it('rejects a symlink inside the rules directory instead of following it', async () => {
    const outside = path.join(root, 'outside.yml');
    await writeFile(outside, withId('ARCH-CORE-001'));
    await symlink(outside, path.join(rulesDir, 'linked.yml'));
    const res = await loadRules(root);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.file).toBe('linked.yml');
  });

  it('rejects a subdirectory named like a rule file', async () => {
    await mkdir(path.join(rulesDir, 'nested.yml'));
    const res = await loadRules(root);
    expect(res.ok).toBe(false);
  });

  it('accepts an empty rules directory as zero rules, present', async () => {
    const res = await loadRules(root);
    expect(res).toEqual({ ok: true, value: { rules: [], rulesDirPresent: true } });
  });
});
