// packages/core/src/constitution/pattern-loader.ts
//
// Loads project-local design patterns from .ai-kit/constitution/patterns/*.yml
// (roadmap Phase 3). A pattern is guidance that rules can link to. Fail closed:
// an invalid pattern file is an error, not a silently missing pattern.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { Errors, PatternSchema, err, ok, type Pattern, type Result } from '@agentic-sdlc-kit/contracts';

export const PATTERNS_DIR_RELATIVE = path.join('.ai-kit', 'constitution', 'patterns');
const PATTERN_FILE = /\.ya?ml$/i;

export async function loadPatterns(projectRoot: string): Promise<Result<Pattern[]>> {
  const dir = path.join(projectRoot, PATTERNS_DIR_RELATIVE);
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal(`cannot read ${PATTERNS_DIR_RELATIVE}`, {}, cause));
  }
  const patterns: Pattern[] = [];
  for (const entry of entries.filter((e) => PATTERN_FILE.test(e.name)).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) {
      return err(Errors.contractInvalid(`${entry.name}: pattern entries must be regular files`, { file: entry.name }));
    }
    const text = await fs.readFile(path.join(dir, entry.name), 'utf8');
    let doc: unknown;
    try {
      doc = parseYaml(text);
    } catch (cause) {
      return err(Errors.contractInvalid(`${entry.name}: YAML syntax error`, { file: entry.name }, cause));
    }
    const parsed = PatternSchema.safeParse(doc);
    if (!parsed.success) {
      return err(
        Errors.contractInvalid(`${entry.name}: pattern failed schema validation`, {
          file: entry.name,
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        }),
      );
    }
    patterns.push(parsed.data);
  }
  return ok(patterns);
}
