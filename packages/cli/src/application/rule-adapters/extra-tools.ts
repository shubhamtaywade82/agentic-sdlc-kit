// packages/cli/src/application/rule-adapters/extra-tools.ts
//
// Additional deterministic ToolSpec definitions (brakeman, bundler-audit, reek)
// for constitution linter checks without exceeding linter.ts line limits.

function asArray(v: unknown): unknown[] | null {
  return Array.isArray(v) ? v : null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

export interface ExtraToolSpec {
  readonly binary: string;
  readonly argv: (files: readonly string[]) => readonly string[];
  readonly parse: (
    json: unknown,
    root: string,
    rel: (root: string, file: string) => string,
  ) => Array<{ file: string; code: string; line: number; message: string }> | null;
  readonly wholeModule?: boolean;
}

export const BRAKEMAN_SPEC: ExtraToolSpec = {
  binary: 'brakeman',
  argv: () => ['--no-pager', '--quiet', '--format', 'json'],
  wholeModule: true,
  parse: (json, root, rel) => {
    const rec = asRecord(json);
    const warnings = rec ? asArray(rec['warnings']) : null;
    if (warnings === null) return null;
    const out: Array<{ file: string; code: string; line: number; message: string }> = [];
    for (const w of warnings) {
      const wr = asRecord(w);
      if (!wr || typeof wr['file'] !== 'string' || typeof wr['message'] !== 'string') return null;
      const code = String(wr['check_name'] ?? wr['warning_type'] ?? 'Brakeman');
      out.push({ file: rel(root, wr['file']), code, line: Number(wr['line'] ?? 1), message: wr['message'] });
    }
    return out;
  },
};

export const BUNDLER_AUDIT_SPEC: ExtraToolSpec = {
  binary: 'bundler-audit',
  argv: () => ['check', '--format', 'json'],
  wholeModule: true,
  parse: (json, root, rel) => {
    const rec = asRecord(json);
    const results = rec ? asArray(rec['results']) : null;
    if (results === null) return null;
    const out: Array<{ file: string; code: string; line: number; message: string }> = [];
    for (const r of results) {
      const rr = asRecord(r);
      const adv = rr ? asRecord(rr['advisory']) : null;
      const gem = rr ? asRecord(rr['gem']) : null;
      if (!rr || !adv || typeof adv['title'] !== 'string') continue;
      const code = String(adv['cve'] ?? adv['ghsa'] ?? adv['id'] ?? 'Vulnerability');
      const gemName = typeof gem?.['name'] === 'string' ? `${gem['name']}: ` : '';
      out.push({ file: rel(root, 'Gemfile.lock'), code, line: 1, message: `${gemName}${adv['title']}` });
    }
    return out;
  },
};

export const REEK_SPEC: ExtraToolSpec = {
  binary: 'reek',
  argv: (files) => ['--format', 'json', ...files],
  parse: (json, root, rel) => {
    const items = asArray(json);
    if (items === null) return null;
    const out: Array<{ file: string; code: string; line: number; message: string }> = [];
    for (const it of items) {
      const ir = asRecord(it);
      const lines = ir ? asArray(ir['lines']) : null;
      if (!ir || typeof ir['source'] !== 'string' || typeof ir['smell_type'] !== 'string') return null;
      out.push({
        file: rel(root, ir['source']),
        code: ir['smell_type'],
        line: Number(lines?.[0] ?? 1),
        message: String(ir['message'] ?? ir['smell_type']),
      });
    }
    return out;
  },
};
