// plugins/sdlc-guard/tests/sql-heredoc.test.ts
// A heredoc body fed to a SQL client is executed as SQL, not shell. A destructive statement in that body
// asks, as the same statement passed with -c already does. A body that shells out through the client's
// escape hatch asks too. Statements that remove no rows or tables stay allowed.
import { describe, expect, it } from 'vitest';
import { decideBash } from '../policies/decision';

const DESTRUCTIVE_SQL_BODIES = [
  "psql <<'SQL'\nDROP TABLE users;\nSQL",
  "psql <<SQL\nDROP DATABASE shop;\nSQL",
  "mysql shop <<'SQL'\nTRUNCATE TABLE orders;\nSQL",
  "sqlite3 app.db <<'SQL'\nDELETE FROM sessions;\nSQL",
  "psql <<'SQL'\nBEGIN;\nDELETE FROM invoices;\nCOMMIT;\nSQL",
  // A comment before the statement must not hide it.
  "psql <<'SQL'\n-- cleanup\nDELETE FROM invoices;\nSQL",
  // A later statement is judged on its own, even when an earlier one has a WHERE.
  "psql <<'SQL'\nDELETE FROM a WHERE id = 1;\nDELETE FROM b;\nSQL",
  "psql <<'SQL'\nWITH old AS (SELECT 1) DELETE FROM sessions;\nSQL",
  "cat <<'SQL' | psql\nTRUNCATE orders;\nSQL",
  "psql <<'SQL' | tee run.log\nDROP TABLE users;\nSQL",
];

const SHELL_ESCAPE_BODIES = [
  "psql <<'SQL'\n\\! rm -rf /tmp/x\nSQL",
  "sqlite3 app.db <<'SQL'\n.shell rm -rf /tmp/x\nSQL",
  "mysql shop <<'SQL'\nsystem rm -rf /tmp/x\nSQL",
];

const SAFE_SQL_BODIES = [
  "psql <<'SQL'\nSELECT count(*) FROM users;\nSQL",
  "psql <<'SQL'\nDELETE FROM sessions WHERE expires_at < now();\nSQL",
  "psql <<'SQL'\nUPDATE users SET name = 'x' WHERE id = 1;\nSQL",
  "psql <<'SQL'\nCREATE TABLE t (id int);\nSQL",
  // Not a SQL client: the body is data, as #406 decided.
  "cat <<'EOF'\nDROP TABLE users;\nEOF",
];

describe('sdlc-guard SQL heredoc bodies', () => {
  it.each(DESTRUCTIVE_SQL_BODIES)('asks before a destructive statement in a SQL body: %s', (cmd) => {
    expect(decideBash(cmd).kind).toBe('ask');
  });

  it.each(SHELL_ESCAPE_BODIES)('asks before a SQL body that shells out: %s', (cmd) => {
    expect(decideBash(cmd).kind).toBe('ask');
  });

  it.each(SAFE_SQL_BODIES)('allows a SQL body that removes nothing: %s', (cmd) => {
    expect(decideBash(cmd).kind).toBe('allow');
  });

  it('still classifies a shell line inside a SQL body, because the body stays in the command stream', () => {
    expect(decideBash("psql <<'SQL'\nrm -rf /tmp/x\nSQL").kind).toBe('ask');
  });

  it('applies the same DELETE rule to -c, so a DELETE with no WHERE asks there too', () => {
    expect(decideBash('psql -c "DELETE FROM sessions"').kind).toBe('ask');
    expect(decideBash('psql -c "DELETE FROM sessions WHERE id = 1"').kind).toBe('allow');
  });
});
