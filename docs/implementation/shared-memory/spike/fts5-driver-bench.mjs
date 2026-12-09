// DR-1 driver spike (scratch only, not part of the repository).
// Usage: <node> bench.mjs <better-sqlite3|node:sqlite> <entries> <workdir>
// Same workload for both drivers: FTS5 index over synthetic engineering-memory rows,
// scope-filtered MATCH queries, and a count check. Prints one JSON line.
import { statSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const [driver, entriesArg, workdir] = process.argv.slice(2);
const N = Number(entriesArg ?? 10000);
const Q = 500;

// Dynamic import with a quoted literal: the boundary scanner reads it, and no module loader is used.
async function openDb(file) {
  if (driver === 'better-sqlite3') {
    const { default: Database } = await import('better-sqlite3');
    const db = new Database(file);
    return {
      exec: (sql) => db.exec(sql),
      prepare: (sql) => db.prepare(sql),
      tx: (fn) => db.transaction(fn)(),
      close: () => db.close(),
    };
  }
  if (driver === 'node:sqlite') {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(file);
    return {
      exec: (sql) => db.exec(sql),
      prepare: (sql) => db.prepare(sql),
      tx: (fn) => {
        db.exec('BEGIN');
        try {
          const out = fn();
          db.exec('COMMIT');
          return out;
        } catch (cause) {
          db.exec('ROLLBACK');
          throw cause;
        }
      },
      close: () => db.close(),
    };
  }
  throw new Error(`unknown driver ${driver}`);
}

// Deterministic PRNG so every run and every driver sees identical data.
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const VOCAB = Array.from({ length: 2000 }, (_, i) => `tok${i.toString(36)}${['alpha', 'beta', 'gamma', 'delta'][i % 4]}`);
const word = () => VOCAB[Math.floor(rnd() * VOCAB.length)];
const sentence = (n) => Array.from({ length: n }, word).join(' ');

const rows = Array.from({ length: N }, (_, i) => ({
  id: `mem-${i}`,
  scope: i % 3 === 0 ? 'project' : 'organization',
  title: sentence(6),
  content: sentence(30),
  tags: `domain:${word()} provenance:run-${i % 50}`,
}));
const queries = Array.from({ length: Q }, () => `${word()} OR ${word()}`);

rmSync(workdir, { recursive: true, force: true });
mkdirSync(workdir, { recursive: true });
const file = join(workdir, 'index.db');
const db = await openDb(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
db.exec('CREATE VIRTUAL TABLE mem_fts USING fts5(id UNINDEXED, scope UNINDEXED, title, content, tags)');

const insert = db.prepare('INSERT INTO mem_fts (id, scope, title, content, tags) VALUES (?, ?, ?, ?, ?)');
const t0 = performance.now();
db.tx(() => {
  for (const r of rows) insert.run(r.id, r.scope, r.title, r.content, r.tags);
});
const insertMs = performance.now() - t0;

const search = db.prepare(
  'SELECT id FROM mem_fts WHERE mem_fts MATCH ? AND scope = ? ORDER BY bm25(mem_fts) LIMIT 10',
);
const latencies = [];
let hits = 0;
for (const q of queries) {
  const s = performance.now();
  hits += search.all(q, 'project').length + search.all(q, 'organization').length;
  latencies.push(performance.now() - s);
}
latencies.sort((a, b) => a - b);
const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor(p * latencies.length))];

const count = db.prepare('SELECT COUNT(*) AS n FROM mem_fts').all()[0].n;
db.close();

console.log(
  JSON.stringify({
    driver,
    node: process.version,
    entries: N,
    countOk: count === N,
    insertMs: Math.round(insertMs),
    insertPerSec: Math.round((N / insertMs) * 1000),
    queries: Q * 2,
    queryP50ms: Number(pct(0.5).toFixed(3)),
    queryP95ms: Number(pct(0.95).toFixed(3)),
    hitsTotal: hits,
    fileBytes: statSync(file).size,
  }),
);
