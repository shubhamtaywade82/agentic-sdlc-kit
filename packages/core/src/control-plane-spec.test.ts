// The SPEC specification is pinned by digest so every repository can
// reference the same authoritative text (ADR-0046 §1). This test makes a
// silent edit or a truncated copy fail in CI. A deliberate edit changes the
// spec version, records a revision note and an amendment ADR, and moves every
// in-repository pin (this file, NEMESIS_SPEC.sha256) in the same change.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SPEC = `${ROOT}docs/architecture/NEMESIS_SPEC.md`;
const SPEC_DIGEST_FILE = `${ROOT}docs/architecture/NEMESIS_SPEC.sha256`;
const ADR = `${ROOT}docs/adr/ADR-0046-nemesis-control-plane-conformance.md`;
const AMENDMENT_ADR = `${ROOT}docs/adr/ADR-0063-nemesis-spec-1-3-merge-and-release.md`;
const EXPECTED_VERSION = '1.3.0';
const EXPECTED_SHA256 = '52801e96bd3b0465fd4650bcbb1fd0a024644a419e2be8be3f340a5c52987c2b';

const specText = (): string => readFileSync(SPEC, 'utf8');
const specDigest = (): string => createHash('sha256').update(readFileSync(SPEC)).digest('hex');

describe(`SPEC v${EXPECTED_VERSION} canonical spec`, () => {
  it('ships the canonical specification', () => {
    expect(existsSync(SPEC)).toBe(true);
    if (!existsSync(SPEC)) return;
    expect(specDigest()).toBe(EXPECTED_SHA256);
  });

  it('declares the pinned version in its front matter', () => {
    const frontMatter = specText().split('\n---\n')[0] ?? '';
    expect(frontMatter).toMatch(
      new RegExp(`^version: ${EXPECTED_VERSION.replaceAll('.', '\\.')}$`, 'm'),
    );
  });

  it('keeps the published digest file in step with the spec', () => {
    const [digest, path] = readFileSync(SPEC_DIGEST_FILE, 'utf8').trim().split(/\s+/);
    expect(path).toBe('docs/architecture/NEMESIS_SPEC.md');
    expect(digest).toBe(specDigest());
  });

  it('records a revision note for the current version', () => {
    expect(specText()).toMatch(
      new RegExp(`^## .*revision notes \\(v${EXPECTED_VERSION.replaceAll('.', '\\.')}`, 'm'),
    );
  });

  it('ships the conformance ADR beside it', () => {
    expect(existsSync(ADR)).toBe(true);
  });

  it('ships the amendment ADR, which cites the current version and digest', () => {
    expect(existsSync(AMENDMENT_ADR)).toBe(true);
    if (!existsSync(AMENDMENT_ADR)) return;
    const adr = readFileSync(AMENDMENT_ADR, 'utf8');
    expect(adr).toContain(`v${EXPECTED_VERSION}`);
    expect(adr).toContain(specDigest());
  });

  // The policy engine gates exactly these kinds on fresh evidence
  // (policy.freshness.test.ts). The normative POL-06 row must name every one,
  // so the spec and the engine cannot drift apart silently.
  it('names every evidence-gated action in the POL-06 rule', () => {
    const row = specText()
      .split('\n')
      .find((line) => line.startsWith('| POL-06 |'));
    expect(row).toBeDefined();
    for (const action of ['Commit', 'push', 'PR', 'release', 'publish']) {
      expect(row).toContain(action);
    }
    expect(row).toMatch(/failed, stale, missing or unknown evidence/);
    expect(row).toContain('| DENY |');
  });

  // The risk-band table (§12.1) is the authorization model. v1.1.0 to v1.3.0
  // leave it exactly as v1.0.0 published it; the standing approval below the
  // table says how R3's approval may be given, never which band an action has.
  it('keeps the §12.1 risk-band rows exactly as v1.0.0 published them', () => {
    const rows = specText()
      .split('\n')
      .filter((line) => /^\| R[0-4] \|/.test(line));
    expect(rows).toEqual([
      '| R0 | Read files, inspect Git, search code | Automatic |',
      '| R1 | Edit files within approved workspace | Automatic within task contract |',
      '| R2 | Dependency changes, migrations, broad refactoring | Plan + verification required |',
      '| R3 | Push, create release, publish package, modify shared services | Explicit human approval |',
      '| R4 | Production deploy, destructive data ops, security-control bypass | Blocked unless an explicit privileged procedure authorizes |',
    ]);
  });

  // REG-015 (ADR-0061): the clause must stay narrow. Each excluded action is
  // named, so widening the standing approval cannot pass without this failing.
  it('limits the standing approval to feature-branch work with current evidence', () => {
    const clause = specText().split('#### Standing approval\n')[1]?.split('\n### ')[0] ?? '';
    expect(clause).toContain('`commit`');
    expect(clause).toContain('`push` to a branch that is neither the default branch nor protected');
    expect(clause).toContain('`pull-request`');
    expect(clause).toMatch(/POL-06/);
    for (const excluded of [
      'push to the default or a protected branch',
      'force-push',
      'publish from an agent',
      'shared-service change',
      'any R4 operation',
    ]) {
      expect(clause).toContain(excluded);
    }
    expect(clause).toMatch(/MUST NOT take a standing approval from a repository file/);
  });

  // ADR-0063: merge and release join only in autonomous mode, and only on evidence.
  it('covers merge and release only in autonomous mode, on passed checks and a second review', () => {
    const clause = specText().split('#### Standing approval\n')[1]?.split('\n### ')[0] ?? '';
    const [, autonomous = ''] = clause.split('In a repository that autonomous mode covers');
    expect(autonomous).toContain('`merge`');
    expect(autonomous).toContain('`release`');
    expect(autonomous).toContain('every required check has passed on the exact head');
    expect(autonomous).toContain('a session that did not author');
    expect(autonomous).toMatch(/failed, stale, missing or unknown check, or a missing review/);
    expect(clause).toMatch(/Outside autonomous mode it never covers a merge or a release/);
  });

  // AGENTS.md is what agents read. It must grant what the clause grants and
  // still ask for everything the clause leaves out.
  it('gives agents the same standing approval in AGENTS.md, and no more', () => {
    const agents = readFileSync(`${ROOT}AGENTS.md`, 'utf8');
    const section = agents.split('## 4. Safety Boundaries')[1]?.split('\n## ')[0] ?? '';
    const [asks = '', standing = ''] = section.split('**Standing approval');
    for (const gated of [
      'Merging',
      '`main`',
      'protected branch',
      'releases',
      'force-push',
      'Publishing',
    ]) {
      expect(asks).toContain(gated);
    }
    expect(standing).toContain('ADR-0061');
    expect(standing).toContain('commit to a feature branch');
    expect(standing).toContain('open or update its pull request');
    expect(standing).toMatch(/POL-06/);
    expect(standing).toMatch(/covers nothing in the list above/);
  });

  it('gives agents merge and release only as the autonomous clause does', () => {
    const agents = readFileSync(`${ROOT}AGENTS.md`, 'utf8');
    const [, autonomous = ''] = agents.split('**Autonomous mode (ADR-0063)');
    expect(autonomous).toContain('/etc/agentic-sdlc-kit/autonomy.json');
    expect(autonomous).toContain('required check');
    expect(autonomous).toContain('did not author');
    expect(autonomous).toMatch(/ask the user/);
  });
});
