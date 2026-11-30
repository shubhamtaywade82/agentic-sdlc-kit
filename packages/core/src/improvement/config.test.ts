import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadImprovementConfig, parseImprovementConfig } from './config.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'improve-config-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('improvement config', () => {
  it('a missing file means the defaults: capture is off', async () => {
    const r = await loadImprovementConfig(dir);
    expect(r).toEqual({ ok: true, value: { version: 1, kitFeedback: { capture: false } } });
  });

  it('reads an explicit opt-in from .ai-kit/improvement.yml', async () => {
    await mkdir(path.join(dir, '.ai-kit'));
    await writeFile(path.join(dir, '.ai-kit', 'improvement.yml'), 'version: 1\nkitFeedback:\n  capture: true\n');
    const r = await loadImprovementConfig(dir);
    expect(r.ok && r.value.kitFeedback.capture).toBe(true);
  });

  it('fills defaults when only the version is given', () => {
    const r = parseImprovementConfig('version: 1\n');
    expect(r.ok && r.value.kitFeedback.capture).toBe(false);
  });

  it('rejects an unknown key and names where it is', () => {
    const r = parseImprovementConfig('version: 1\nkitFeedback:\n  upload: true\n');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toMatch(/kitFeedback/);
      expect(r.error).toMatch(/upload/);
    }
  });

  it('rejects a wrong type and names the field path', () => {
    const r = parseImprovementConfig('version: 1\nkitFeedback:\n  capture: "yes"\n');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^kitFeedback\.capture:/);
  });

  it('rejects invalid YAML and YAML aliases', () => {
    expect(parseImprovementConfig('version: [1').ok).toBe(false);
    const alias = 'base: &a { capture: true }\nversion: 1\nkitFeedback: *a\n';
    expect(parseImprovementConfig(alias)).toEqual({ ok: false, error: 'not valid YAML' });
  });
});
