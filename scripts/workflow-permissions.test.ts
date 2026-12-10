// scripts/workflow-permissions.test.ts
//
// Structural checks on privileged workflows (ADR-0028 P2.5). The discovery workflow may write
// issues and nothing else, and must never run pull request code. A plain line parser is enough
// for the `permissions:` blocks, and keeps this tooling test free of a YAML dependency.

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

type Scopes = Record<string, string>;

/** Every `permissions:` block in the file, top level and per job, as scope → access. */
export function permissionBlocks(yaml: string): Scopes[] {
  const lines = yaml.split('\n');
  const blocks: Scopes[] = [];
  lines.forEach((line, i) => {
    const head = /^(\s*)permissions:\s*(\S.*)?$/.exec(line);
    if (!head) return;
    if (head[2] !== undefined && !head[2].startsWith('#'))
      return void blocks.push({ '*': head[2].trim() });
    const indent = head[1]?.length ?? 0;
    const scopes: Scopes = {};
    for (const next of lines.slice(i + 1)) {
      const m = /^(\s*)([a-z-]+):\s*([a-z-]+)/.exec(next);
      if (next.trim() === '' || next.trim().startsWith('#')) continue;
      if (!m || (m[1]?.length ?? 0) <= indent) break;
      scopes[m[2] as string] = m[3] as string;
    }
    blocks.push(scopes);
  });
  return blocks;
}

describe('permissionBlocks', () => {
  test('reads top-level and job-level blocks, including inline values', () => {
    const yaml =
      'permissions:\n  contents: read\n  # note\n  issues: write\njobs:\n  a:\n    permissions: write-all\n';
    assert.deepEqual(permissionBlocks(yaml), [
      { contents: 'read', issues: 'write' },
      { '*': 'write-all' },
    ]);
  });
});

describe('improvement-discovery.yml', () => {
  const yaml = read('.github/workflows/improvement-discovery.yml');

  test('has exactly one permissions block: contents read, issues write', () => {
    assert.deepEqual(permissionBlocks(yaml), [{ contents: 'read', issues: 'write' }]);
  });

  test('never runs on pull requests, and checks out the default branch only', () => {
    assert.doesNotMatch(yaml, /^\s*pull_request(_target)?:/m);
    assert.match(yaml, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
    assert.match(yaml, /persist-credentials: false/);
  });

  test('writes issues only when sync is opted into', () => {
    assert.match(yaml, /vars\.KIT_IMPROVE_SYNC == 'true'/);
    assert.match(yaml, /if \[ "\$SYNC" = "true" \]; then args\+=\(--sync\); fi/);
  });
});

describe('CI-006 ci-agent execution path (SEC-01: vendored, repo-provenanced)', () => {
  for (const wf of ['ai-review.yml', 'ai-autofix.yml', 'ollama-cloud.yml']) {
    const yaml = read(`.github/workflows/${wf}`);
    test(`${wf} invokes the vendored .github/actions/ci-agent, never the external repo`, () => {
      assert.match(yaml, /uses:\s*\.\/\.github\/actions\/ci-agent/);
      assert.doesNotMatch(yaml, /uses:\s*shubhamtaywade82\/ci-agent\/action@/);
      assert.doesNotMatch(yaml, /working-directory:\s*tools\/ci-agent/);
    });
  }

  test('the vendored ci-agent tree matches its MANIFEST.json hashes byte-for-byte', async () => {
    // SEC-01: the action is now in-repo, so its provenance is this repo's
    // own history — and this hash check is the tamper-evidence. The
    // manifest records the verbatim copy of the upstream pinned SHA.
    const manifest = JSON.parse(read('.github/actions/ci-agent/MANIFEST.json')) as {
      source: string;
      pinnedSha: string;
      files: Record<string, string>;
    };
    assert.equal(manifest.source, 'shubhamtaywade82/ci-agent');
    assert.match(manifest.pinnedSha, /^[0-9a-f]{40}$/);
    const { createHash } = await import('node:crypto');
    const { execFileSync } = await import('node:child_process');
    const actionRoot = path.join(ROOT, '.github/actions/ci-agent');
    const actual = new Set<string>();
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else actual.add(path.relative(actionRoot, full).split(path.sep).join('/'));
      }
    };
    walk(actionRoot);
    const declared = new Set([...Object.keys(manifest.files), 'MANIFEST.json']);
    assert.deepEqual(
      [...actual].sort(),
      [...declared].sort(),
      'vendored tree and MANIFEST.json disagree on the file list',
    );
    // Every declared file must also be GIT-TRACKED. The manifest check
    // above reads the working tree, which locally contains files that
    // .gitignore may have silently excluded from commits (this bit the
    // vendored dist once: present locally, absent from CI checkouts).
    const tracked = new Set(
      execFileSync('git', ['ls-files', '.github/actions/ci-agent'], { cwd: ROOT })
        .toString()
        .split('\n')
        .filter((p) => p.length > 0)
        .map((p) => path.relative('.github/actions/ci-agent', p).split(path.sep).join('/')),
    );
    for (const rel of declared) {
      assert.ok(
        tracked.has(rel),
        `vendored file is not git-tracked (ignored by .gitignore?): ${rel}`,
      );
    }
    for (const [rel, expected] of Object.entries(manifest.files)) {
      const digest = createHash('sha256')
        .update(readFileSync(path.join(actionRoot, rel)))
        .digest('hex');
      assert.equal(digest, expected, `vendored file drifted from manifest: ${rel}`);
    }
  });

  test('vendored action.yml keeps the documented inputs the workflows pass', () => {
    const actionYml = read('.github/actions/ci-agent/action.yml');
    for (const input of ['mode', 'config', 'github-token', 'ollama-api-key']) {
      assert.match(actionYml, new RegExp(`^\\s+${input.replace(/-/g, '\\-')}:`, 'm'), `missing input: ${input}`);
    }
    assert.match(actionYml, /main:\s*dist\/index\.js/);
  });
});

describe('model fallback', () => {
  for (const wf of ['ai-review.yml', 'ollama-cloud.yml']) {
    test(`${wf} reads the review variable, then the default tag, never the bare variable`, () => {
      const yaml = read(`.github/workflows/${wf}`);
      assert.doesNotMatch(yaml, /vars\.OLLAMA_MODEL_REVIEW \}\}/);
      assert.match(yaml, /vars\.OLLAMA_MODEL_REVIEW \|\| 'gpt-oss:120b' \}\}/);
    });
  }

  test('ai-autofix.yml reads the fix variable, then the default tag, never the bare variable', () => {
    const yaml = read('.github/workflows/ai-autofix.yml');
    assert.doesNotMatch(yaml, /vars\.OLLAMA_MODEL_FIX \}\}/);
    assert.match(yaml, /vars\.OLLAMA_MODEL_FIX \|\| 'gpt-oss:120b' \}\}/);
  });
});

describe('ai-autofix.yml scheduled issue repair visibility', () => {
  const yaml = read('.github/workflows/ai-autofix.yml');

  test('a fix-issue configuration error fails the run, not only the action step', () => {
    assert.match(yaml, /id: issue_fix/);
    assert.match(yaml, /if: \$\{\{ always\(\) && steps\.issue_fix\.outputs\.outcome == 'config-error' \}\}/);
    assert.match(yaml, /configuration error: \$REASON"\n\s+exit 1/);
  });

  test('the token presence check reports presence only, never the token value', () => {
    assert.match(yaml, /AUTOFIX_TOKEN: \$\{\{ steps\.app_token\.outputs\.token \|\| secrets\.GITHUB_TOKEN \}\}/);
    assert.doesNotMatch(yaml, /echo[^\n]*\$AUTOFIX_TOKEN/);
    assert.match(yaml, /autofix token: present/);
  });
});

// SEC-08: debug workflows (tmp model probe, TMP fix-mode smoke, PII scan) previously
// rode AI-generated feature branches and were only dropped by squash-merges. This
// suite runs in CI on every PR, so a `tmp*` workflow sneaking toward main fails here
// before any human merge decision is made.
describe('no debug or temporary workflows in .github/workflows', () => {
  const dir = path.join(ROOT, '.github/workflows');
  const files = readdirSync(dir).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));

  test('every workflow filename matches the committed lowercase kebab-name registry', () => {
    // The known workflow set on main. Anything new must be added here deliberately,
    // which forces the PR reviewer to look at `.github/` diffs on AI branches.
    const known = new Set([
      'ai-autofix.yml',
      'ai-review.yml',
      'ci.yml',
      'deploy-docs.yml',
      'driver-spike.yml',
      'ecosystem-sync.yml',
      'improvement-discovery.yml',
      'ollama-cloud.yml',
      'package-consumer.yml',
      'publish.yml',
      'release-please.yml',
    ]);
    assert.deepEqual([...files].sort(), [...known].sort());
  });

  test('no tmp/debug/scratch-named workflow file exists', () => {
    const offenders = files.filter((f) => /^(tmp|temp|debug|scratch|pi[i]?[-_]?scan)/i.test(f));
    assert.deepEqual(offenders, [], `temporary/debug workflows must never be committed: ${offenders.join(', ')}`);
  });

  test('no workflow filename contains tmp or temp anywhere (not just as a prefix)', () => {
    const offenders = files.filter((f) => /tmp|temp/i.test(f));
    assert.deepEqual(offenders, [], `unexpected temporary workflow files: ${offenders.join(', ')}`);
  });
});
