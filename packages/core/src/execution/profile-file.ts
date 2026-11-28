// packages/core/src/execution/profile-file.ts
//
// Parses .ai-kit/execution.yml. The format is JSON-compatible YAML, so a parse error or an unknown
// key is an error, never a silently weaker profile.

import { parse as parseYaml } from 'yaml';
import { ExecutionProfileSchema, type ExecutionProfile } from '@agentic-sdlc-kit/contracts';

export function parseExecutionProfile(text: string): { ok: true; value: ExecutionProfile } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = parseYaml(text, { maxAliasCount: 0 });
  } catch {
    return { ok: false, error: 'not valid YAML' };
  }
  const parsed = ExecutionProfileSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'failed validation' };
  return { ok: true, value: parsed.data };
}
