// packages/core/src/knowledge/export.ts
//
// `kit knowledge export --dry-run` (ADR-0027). Builds the manifest of rules a repository would share,
// with every text scanned by the secret detector first. Read-only and offline: nothing is written,
// and nothing is contacted. A rule that fails the scan is refused by id, never by its content.

import { detectSecrets } from '../secret-guard/detector.js';
import { loadRules } from '../constitution/rule-loader.js';
import type { EngineeringRule, Result } from '@agentic-sdlc-kit/contracts';
import { Errors, err, ok } from '@agentic-sdlc-kit/contracts';

export interface ExportManifest {
  readonly schemaVersion: 1;
  readonly mode: 'dry-run';
  readonly filesWritten: 0;
  readonly namespace: string;
  readonly shared: { id: string; title: string }[];
  // Rules that were not marked shareable. They are counted, never listed in full.
  readonly keptLocal: number;
  // Rules refused by the secret scan. Named by id only; the matched text is never echoed.
  readonly refused: { id: string; reason: string }[];
  readonly scanned: number;
}

const NAMESPACE = /^[a-z][a-z0-9-]{1,40}$/;

function scanRule(rule: EngineeringRule): string | null {
  const texts: [string, string][] = [
    ['statement', rule.statement],
    ['rationale', rule.rationale],
    ['title', rule.title],
  ];
  for (const [field, text] of texts) {
    const findings = detectSecrets(text, 'file-read');
    if (findings.length > 0) return `the ${field} matched a secret pattern`;
  }
  return null;
}

/** Pure given the rules: builds the manifest. */
export function buildExportManifest(rules: readonly EngineeringRule[], namespace: string): ExportManifest {
  const shared: { id: string; title: string }[] = [];
  const refused: { id: string; reason: string }[] = [];
  let keptLocal = 0;
  for (const rule of rules) {
    if (!rule.shareable) {
      keptLocal += 1;
      continue;
    }
    const reason = scanRule(rule);
    if (reason !== null) {
      refused.push({ id: rule.id, reason });
      continue;
    }
    shared.push({ id: rule.id, title: rule.title });
  }
  return {
    schemaVersion: 1,
    mode: 'dry-run',
    filesWritten: 0,
    namespace,
    shared: shared.sort((a, b) => a.id.localeCompare(b.id)),
    keptLocal,
    refused: refused.sort((a, b) => a.id.localeCompare(b.id)),
    scanned: rules.length,
  };
}

export async function knowledgeExportDryRun(
  projectRoot: string,
  namespace: string,
): Promise<Result<ExportManifest>> {
  if (!NAMESPACE.test(namespace)) return err(Errors.contractInvalid('namespace must be a short kebab-case name', { namespace }));
  const loaded = await loadRules(projectRoot);
  if (!loaded.ok) return loaded;
  return ok(buildExportManifest(loaded.value.rules.map((l) => l.rule), namespace));
}

