// packages/core/src/constitution/rule-loader.ts
//
// Loads engineering rules from .ai-kit/constitution/rules/*.yml (ADR-0023).
//
// Invariant: fail closed. If any rule file is unreadable, malformed, or
// schema-invalid, the whole load fails. Silently dropping a broken blocking
// rule would turn an enforced standard into an unchecked pass.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseDocument, visit } from 'yaml';
import {
  EngineeringRuleSchema,
  Errors,
  err,
  ok,
  type EngineeringRule,
  type KitError,
  type Result,
} from '@agentic-sdlc-kit/contracts';

export const RULES_DIR_RELATIVE = path.join('.ai-kit', 'constitution', 'rules');

// Rules are small. The cap bounds parser work on hostile or accidental input.
export const MAX_RULE_FILE_BYTES = 256 * 1024;

const RULE_FILE_PATTERN = /\.ya?ml$/i;

export interface LoadedRule {
  readonly file: string;
  readonly rule: EngineeringRule;
}

export interface LoadRulesResult {
  readonly rules: readonly LoadedRule[];
  // False when the project has no constitution yet. That is a valid state,
  // reported explicitly so callers never confuse "absent" with "empty".
  readonly rulesDirPresent: boolean;
}

/**
 * Parses and validates one rule document. Pure: no filesystem access.
 * YAML 1.2 core schema (yaml default), no aliases, no duplicate keys.
 */
export function parseRuleDocument(text: string, file: string): Result<EngineeringRule> {
  if (Buffer.byteLength(text, 'utf8') > MAX_RULE_FILE_BYTES) {
    return err(
      Errors.contractInvalid(`${file}: rule file exceeds ${MAX_RULE_FILE_BYTES} bytes`, { file }),
    );
  }
  const doc = parseDocument(text, { uniqueKeys: true, prettyErrors: false });
  if (doc.errors.length > 0) {
    return err(
      Errors.contractInvalid(`${file}: YAML syntax error`, {
        file,
        issues: doc.errors.map((e) => e.message),
      }),
    );
  }
  // Aliases are rejected by AST, not by parser option: yaml@2 still resolves
  // them under maxAliasCount: 0, so the option alone is not a guarantee.
  if (hasAlias(doc)) {
    return err(Errors.contractInvalid(`${file}: YAML aliases are not allowed in rules`, { file }));
  }
  const parsed = EngineeringRuleSchema.safeParse(doc.toJS());
  if (!parsed.success) {
    return err(
      Errors.contractInvalid(`${file}: rule failed schema validation`, {
        file,
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          code: i.code,
          message: i.message,
        })),
      }),
    );
  }
  return ok(parsed.data);
}

function hasAlias(doc: Parameters<typeof visit>[0]): boolean {
  let found = false;
  visit(doc, {
    Alias() {
      found = true;
      return visit.BREAK;
    },
  });
  return found;
}

async function listRuleFiles(dir: string): Promise<Result<string[] | null>> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (cause) {
    if (isNotFound(cause)) return ok(null);
    return err(Errors.internal(`cannot read rules directory ${dir}`, { dir }, cause));
  }
  const files: string[] = [];
  for (const entry of entries) {
    if (!RULE_FILE_PATTERN.test(entry.name)) continue;
    // Symlinks and directories are rejected, not followed: a rule must come
    // from inside the repository and be a regular file.
    if (!entry.isFile()) {
      return err(
        Errors.contractInvalid(`${entry.name}: rule entries must be regular files`, {
          file: entry.name,
        }),
      );
    }
    files.push(entry.name);
  }
  return ok(files.sort());
}

function isNotFound(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && (cause as { code?: string }).code === 'ENOENT';
}

async function readRuleFile(dir: string, name: string): Promise<Result<LoadedRule>> {
  let text: string;
  try {
    text = await fs.readFile(path.join(dir, name), 'utf8');
  } catch (cause) {
    return err(Errors.internal(`cannot read rule file ${name}`, { file: name }, cause));
  }
  const parsed = parseRuleDocument(text, name);
  if (!parsed.ok) return parsed;
  return ok({ file: name, rule: parsed.value });
}

function findDuplicateIds(loaded: readonly LoadedRule[]): KitError | null {
  const seen = new Map<string, string>();
  for (const { file, rule } of loaded) {
    const first = seen.get(rule.id);
    if (first !== undefined) {
      return Errors.contractInvalid(`duplicate rule id ${rule.id}`, {
        id: rule.id,
        files: [first, file],
      });
    }
    seen.set(rule.id, file);
  }
  return null;
}

/**
 * Loads every rule under `<projectRoot>/.ai-kit/constitution/rules/`.
 * Files are processed in sorted order so results are deterministic.
 */
export async function loadRules(projectRoot: string): Promise<Result<LoadRulesResult>> {
  const dir = path.join(projectRoot, RULES_DIR_RELATIVE);
  const names = await listRuleFiles(dir);
  if (!names.ok) return names;
  if (names.value === null) return ok({ rules: [], rulesDirPresent: false });

  const loaded: LoadedRule[] = [];
  for (const name of names.value) {
    const one = await readRuleFile(dir, name);
    if (!one.ok) return one;
    loaded.push(one.value);
  }
  const dup = findDuplicateIds(loaded);
  if (dup) return err(dup);
  return ok({ rules: loaded, rulesDirPresent: true });
}
