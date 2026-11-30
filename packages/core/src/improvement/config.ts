// packages/core/src/improvement/config.ts
//
// Loads `.ai-kit/improvement.yml` (ADR-0028, ADR-0008). A missing file means the defaults, where
// everything that records or sends data is off. A parse error or unknown key is an error that names
// the field, never a silently weaker configuration.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import {
  DEFAULT_IMPROVEMENT_CONFIG,
  ImprovementConfigSchema,
  type ImprovementConfig,
} from '@agentic-sdlc-kit/contracts';

export type ImprovementConfigResult =
  | { readonly ok: true; readonly value: ImprovementConfig }
  | { readonly ok: false; readonly error: string };

export function improvementConfigPath(projectRoot: string): string {
  return path.join(projectRoot, '.ai-kit', 'improvement.yml');
}

export function parseImprovementConfig(text: string): ImprovementConfigResult {
  let raw: unknown;
  try {
    raw = parseYaml(text, { maxAliasCount: 0 });
  } catch {
    return { ok: false, error: 'not valid YAML' };
  }
  const parsed = ImprovementConfigSchema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue && issue.path.length > 0 ? issue.path.join('.') : '(root)';
  return { ok: false, error: `${where}: ${issue?.message ?? 'failed validation'}` };
}

export async function loadImprovementConfig(projectRoot: string): Promise<ImprovementConfigResult> {
  let text: string;
  try {
    text = await fs.readFile(improvementConfigPath(projectRoot), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, value: DEFAULT_IMPROVEMENT_CONFIG };
    throw err;
  }
  return parseImprovementConfig(text);
}
