// .github/scripts/ecosystem-sync.mjs
//
// Read-only ecosystem synchronization checks (ADR-ECO-005, plan section A4).
// Runs inside the "Ecosystem sync" workflow. Uses `gh` with argument arrays
// (never shell strings) and reads only public repository metadata with the
// job token.
//
// Hard failures (exit 1):
//   - a registered repository is unreachable,
//   - the Mods vendored-plugin provenance commit is not a Kit commit,
//   - the pinned npm-release-kit release tag is missing.
// Drift warnings (summary only, exit 0):
//   - engineering-workflows has not yet delegated npm publication to the
//     pinned kit (REL-003 pending),
//   - workflow `uses:` references in this repository that are not pinned to
//     a full 40-hex commit SHA.

import { spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';

const KIT = 'shubhamtaywade82/agentic-sdlc-kit';
const NPM_RELEASE_KIT = 'shubhamtaywade82/npm-release-kit';
const ENGINEERING_WORKFLOWS = 'shubhamtaywade82/engineering-workflows';
const AGENTIC_MODS = 'shubhamtaywade82/agentic-mods';
const NPM_RELEASE_KIT_PIN = 'v0.2.2';

/** Runs gh with an argument array; returns { ok, stdout }. */
function gh(...args) {
  const r = spawnSync('gh', ['api', ...args], { encoding: 'utf8' });
  return { ok: r.status === 0, stdout: (r.stdout || '').trim() };
}

const registry = JSON.parse(readFileSync('ecosystem/registry.json', 'utf8'));
const summary = [];
const errors = [];
const warn = (msg) => summary.push(`⚠️ ${msg}`);
const ok = (msg) => summary.push(`✅ ${msg}`);
const fail = (msg) => {
  errors.push(msg);
  summary.push(`❌ ${msg}`);
};

// 1. Every registered repository is reachable.
for (const repo of registry.repositories) {
  const r = gh(`repos/${repo.repository}`);
  if (r.ok) ok(`reachable: ${repo.repository}`);
  else fail(`unreachable: ${repo.repository} (registered but missing/inaccessible)`);
}

// 2. The Mods vendored-plugin provenance commit is a real Kit commit.
const provenance = gh(`repos/${AGENTIC_MODS}/contents/plugins/PROVENANCE.json`);
if (!provenance.ok) {
  fail('cannot read agentic-mods/plugins/PROVENANCE.json');
} else {
  try {
    const decoded = JSON.parse(Buffer.from(JSON.parse(provenance.stdout).content, 'base64').toString('utf8'));
    const commit = decoded.commit;
    if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) {
      fail(`PROVENANCE.json commit "${String(commit)}" is not a 40-hex SHA`);
    } else {
      const kitCommit = gh(`repos/${KIT}/commits/${commit}`);
      if (kitCommit.ok) ok(`mods provenance pin ${commit.slice(0, 10)} exists in Kit history`);
      else fail(`mods provenance pin ${commit.slice(0, 10)} is not a Kit commit (stale pin)`);
    }
  } catch (err) {
    fail(`cannot parse PROVENANCE.json: ${String(err)}`);
  }
}

// 3. The pinned npm-release-kit release tag exists.
const tag = gh(`repos/${NPM_RELEASE_KIT}/git/ref/tags/${NPM_RELEASE_KIT_PIN}`);
if (tag.ok) ok(`npm-release-kit tag ${NPM_RELEASE_KIT_PIN} is present`);
else fail(`npm-release-kit tag ${NPM_RELEASE_KIT_PIN} is missing`);

// 4. engineering-workflows delegates npm publication to the pinned kit.
const wfFile = gh(`repos/${ENGINEERING_WORKFLOWS}/contents/.github/workflows/npm-release.yml`);
if (!wfFile.ok) {
  warn('cannot read engineering-workflows npm-release.yml (REL-003 delegation check skipped)');
} else {
  const wf = Buffer.from(JSON.parse(wfFile.stdout).content, 'base64').toString('utf8');
  if (wf.includes(`${NPM_RELEASE_KIT}/.github/workflows/npm-publish.yml@`)) {
    ok('engineering-workflows delegates npm publication to npm-release-kit');
  } else {
    warn('engineering-workflows npm-release.yml does not yet delegate to npm-release-kit (REL-003 pending)');
  }
}

// 5. Workflow `uses:` references in this repository are pinned to SHAs.
// The reference may be followed by end-of-line, whitespace, or a trailing comment: a
// `uses:` line with a comment after the reference is still a `uses:` line, so an
// unpinned reference cannot escape the check by carrying one.
const pinRe = /^(\s*uses:\s*)(\S+)(?:\s.*)?$/;
const localOrDocker = (ref) => ref.startsWith('./') || ref.startsWith('docker://');
let pinWarnings = 0;
for (const file of readdirSync('.github/workflows')) {
  if (!file.endsWith('.yml') && !file.endsWith('.yaml')) continue;
  for (const line of readFileSync(`.github/workflows/${file}`, 'utf8').split('\n')) {
    const m = pinRe.exec(line);
    if (!m) continue;
    const ref = m[2];
    if (localOrDocker(ref)) continue;
    const pin = ref.split('@')[1] ?? '';
    if (/^[0-9a-f]{40}$/.test(pin)) continue;
    warn(`unpinned action reference in ${file}: ${ref} (pin to a full commit SHA)`);
    pinWarnings += 1;
  }
}
if (pinWarnings === 0) ok('all workflow action references in this repository are SHA-pinned');

// Report.
const body = summary.join('\n');
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? '/dev/null', `## Ecosystem sync\n\n${body}\n`);
console.log(body);
if (errors.length > 0) {
  console.error(`::error::ecosystem sync failed with ${errors.length} error(s)`);
  process.exit(1);
}
console.log('ecosystem sync: no hard failures');
