#!/usr/bin/env node
// check-citations.mjs
//
// Verifies every key-prefixed citation in the audit documents against the pinned clones.
// Accepted forms: `key:path`, `key:path:N`, `key:path:N-M`, and the shorthand `:N` / `:N-M`
// that follows a full citation on the same line (it reuses that line's key and path).
// Pins are read from the README table ("| key | shubhamtaywade82/<repo> | `<sha>` |"), so the
// README is the single source of truth. Content is read with `git show <pinned sha>:<path>`,
// so the check does not depend on the clones' working trees.
//
// Usage: node check-citations.mjs --clones <dir holding the clones> [--docs <dir>]
// Output: one line per line-citation with the cited line's text (start and end of a range),
//         then FAIL lines and a summary. Exit status 0 only when every citation resolves.

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const option = (name, fallback) => {
  const i = argv.indexOf(name);
  return i === -1 ? fallback : argv[i + 1];
};
const clonesDir = option('--clones', null);
const docsDir = resolve(option('--docs', here));
if (!clonesDir) {
  console.error('usage: node check-citations.mjs --clones <dir> [--docs <dir>]');
  process.exit(2);
}

const git = (args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const clip = (s) => s.trim().replace(/\s+/g, ' ').slice(0, 110);

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.log(`FAIL ${message}`);
};

// 1. Pins from the README.
const pins = new Map();
const readme = readFileSync(join(docsDir, 'README.md'), 'utf8');
for (const line of readme.split('\n')) {
  const m = line.match(/^\|\s*([a-z]+)\s*\|\s*shubhamtaywade82\/([\w.-]+)\s*\|\s*`([0-9a-f]{40})`/);
  if (m) pins.set(m[1], { repo: m[2], sha: m[3] });
}
if (pins.size !== 8) fail(`expected 8 pins in README, found ${pins.size}`);
for (const [key, { repo, sha }] of pins) {
  let head;
  try {
    head = git(['-C', join(clonesDir, repo), 'rev-parse', 'HEAD']).trim();
  } catch {
    fail(`pin ${key}: no clone at ${join(clonesDir, repo)}`);
    continue;
  }
  if (head === sha) console.log(`PIN  ${key.padEnd(10)} ${sha.slice(0, 7)}  ${repo}`);
  else fail(`pin ${key}: clone HEAD ${head} differs from pinned ${sha}`);
}

// 2. Citations.
const fileCache = new Map();
const linesAt = (key, path) => {
  const id = `${key}\0${path}`;
  if (!fileCache.has(id)) {
    const { repo, sha } = pins.get(key);
    const text = git(['-C', join(clonesDir, repo), 'show', `${sha}:${path}`]);
    fileCache.set(id, text.split('\n'));
  }
  return fileCache.get(id);
};

const TOKEN =
  /`(?:(kit|memory|nexum|mods|rfe|ecosystem|runtime|rubycritic):([^`\s:]+)(?::(\d+)(?:-(\d+))?)?|:(\d+)(?:-(\d+))?)`/g;

// A backticked path:line with no key cannot be resolved to a pin, so it is reported as a failure.
const BARE = /`([\w./-]+\.(?:ts|tsx|js|mjs|jsx|md|json|rb|yml|yaml|sql|css|sh)):(\d+)(?:-\d+)?`/g;

let total = 0;
let lineCitations = 0;
const docNames = readdirSync(docsDir)
  .filter((f) => f.endsWith('.md'))
  .sort();
for (const doc of docNames) {
  readFileSync(join(docsDir, doc), 'utf8')
    .split('\n')
    .forEach((text, index) => {
      const where = `${doc}:${index + 1}`;
      for (const m of text.matchAll(BARE)) {
        fail(`${where} bare citation ${m[1]}:${m[2]} has no key; write key:path:line`);
      }
      let last = null; // most recent full citation on this line, for ":N" shorthand
      for (const m of text.matchAll(TOKEN)) {
        let key;
        let path;
        let from;
        let to;
        if (m[1]) {
          key = m[1];
          path = m[2];
          from = m[3];
          to = m[4];
          last = { key, path };
        } else {
          if (!last) {
            fail(`${where} shorthand ${m[0]} has no full citation earlier on the line`);
            continue;
          }
          ({ key, path } = last);
          from = m[5];
          to = m[6];
        }
        total += 1;
        let content;
        try {
          content = linesAt(key, path);
        } catch {
          fail(`${where} ${key}:${path} is not present at its pinned sha`);
          continue;
        }
        if (from === undefined) continue; // file-only citation: existence checked above
        lineCitations += 1;
        const a = Number(from);
        const b = to === undefined ? a : Number(to);
        const span = b === a ? `${a}` : `${a}-${b}`;
        if (a < 1 || b < a || b > content.length) {
          fail(`${where} ${key}:${path}:${span} is out of range (${content.length} lines)`);
          continue;
        }
        const tail = b === a ? '' : `  ..  ${clip(content[b - 1])}`;
        console.log(`${where}  ${key}:${path}:${span}  ${clip(content[a - 1])}${tail}`);
      }
    });
}
console.log(`\n${total} citations (${lineCitations} with line numbers), ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
