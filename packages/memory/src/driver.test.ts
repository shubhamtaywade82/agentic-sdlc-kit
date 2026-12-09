import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';

// The SQLite driver is pinned to the version the SMP-004 DR-1 matrix passed on (Ubuntu, macOS and Windows, Node 22 and 24).
// These tests guard the pin and prove that the native binding loads and that FTS5, the derived index, works on this platform.
const PINNED_VERSION = '13.2.0';

describe('better-sqlite3 driver pin', () => {
  it('resolves to the exact pinned version', () => {
    // Reads the installed manifest directly. A module loader such as node:module is banned by the ADR-0029 boundary check.
    const manifest = new URL('../node_modules/better-sqlite3/package.json', import.meta.url);
    const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };
    expect(version).toBe(PINNED_VERSION);
  });

  it('opens an in-memory database and runs a parameterised query', () => {
    const db = new Database(':memory:');
    try {
      const row = db.prepare('SELECT ? AS value').get('ok') as { value: string };
      expect(row.value).toBe('ok');
    } finally {
      db.close();
    }
  });

  it('supports FTS5 full-text matching, which the derived index depends on', () => {
    const db = new Database(':memory:');
    try {
      db.exec('CREATE VIRTUAL TABLE docs USING fts5(body)');
      db.prepare('INSERT INTO docs (body) VALUES (?)').run('payment rounding bug in the ledger');
      db.prepare('INSERT INTO docs (body) VALUES (?)').run('unrelated note about deployment');
      const hits = db.prepare('SELECT body FROM docs WHERE docs MATCH ?').all('rounding') as Array<{ body: string }>;
      expect(hits.map((hit) => hit.body)).toEqual(['payment rounding bug in the ledger']);
    } finally {
      db.close();
    }
  });

  it('rejects use of a closed database instead of silently succeeding', () => {
    const db = new Database(':memory:');
    db.close();
    expect(() => db.exec('SELECT 1')).toThrow();
  });
});
