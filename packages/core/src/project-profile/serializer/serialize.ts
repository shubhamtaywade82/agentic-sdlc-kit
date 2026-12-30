// packages/core/src/project-profile/serializer/serialize.ts
//
// Deterministic serializer: ProjectProfile -> .ai-kit/project.yml text.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { codeIntelligenceLines } from '../code-intelligence-section.js';
import { reviewSectionLines } from '../review-section.js';

type Verification = NonNullable<ProjectProfile['verification']>;
type Strength = NonNullable<Verification['strength']>;
type QuickCheck = NonNullable<Verification['quickChecks']>[number];

function quoteYamlSingle(s: string): string {
  // YAML single-quoted scalar: escape ' by doubling.
  return `'${s.replace(/'/g, "''")}'`;
}

export function serializeProfileToYaml(profile: ProjectProfile): string {
  const lines: string[] = [];
  appendHeader(lines, profile);
  appendCommands(lines, profile);
  appendOptionalSections(lines, profile);
  return lines.join('\n') + '\n';
}

export const serializeProfileYaml = serializeProfileToYaml;

function appendHeader(lines: string[], profile: ProjectProfile): void {
  lines.push(`schemaVersion: ${profile.schemaVersion}`);
  lines.push(`name: ${profile.name}`);
  if (profile.kind !== undefined) {
    lines.push(`kind: ${profile.kind}`);
  }
  if (profile.strictness !== undefined) {
    lines.push(`strictness: ${profile.strictness}`);
  }
  lines.push('stack:');
  for (const s of profile.stack) {
    lines.push(`  - ${s}`);
  }
}

function appendCommands(lines: string[], profile: ProjectProfile): void {
  const entries = Object.entries(profile.commands).filter(([, cmds]) => cmds && cmds.length > 0);
  if (entries.length === 0) {
    lines.push('commands: {}');
    return;
  }
  lines.push('commands:');
  for (const [category, cmds] of entries) {
    lines.push(`  ${category}:`);
    for (const cmd of cmds!) {
      lines.push(`    - [${cmd.map(quoteYamlSingle).join(', ')}]`);
    }
  }
}

/**
 * Optional top-level sections. Emitted on every path: an earlier version
 * returned before these when `commands` was empty and silently dropped them.
 */
function appendOptionalSections(lines: string[], profile: ProjectProfile): void {
  appendRelease(lines, profile);
  if (profile.codeIntelligence) lines.push(...codeIntelligenceLines(profile.codeIntelligence));
  if (profile.review) lines.push(...reviewSectionLines(profile.review));
  appendStopGate(lines, profile);
  appendBudgets(lines, profile);
  appendApprovals(lines, profile);
  appendRouting(lines, profile);
  if (profile.constitution) {
    lines.push('constitution:');
    lines.push(`  required: ${profile.constitution.required}`);
  }
  if (profile.reuseDecisions) {
    lines.push('reuseDecisions:');
    lines.push(`  required: ${profile.reuseDecisions.required}`);
  }
  appendVerification(lines, profile.verification);
}

function appendRelease(lines: string[], profile: ProjectProfile): void {
  if (!profile.release) return;
  lines.push('release:');
  lines.push(`  channel: ${profile.release.channel}`);
}

function appendStopGate(lines: string[], profile: ProjectProfile): void {
  const stopGate = profile.stopGate;
  if (!stopGate) return;
  const entries: string[] = [];
  if (stopGate.build !== undefined) entries.push(`  build: ${stopGate.build}`);
  if (stopGate.preexisting !== undefined) entries.push(`  preexisting: ${stopGate.preexisting}`);
  if (stopGate.baseline !== undefined) entries.push(`  baseline: ${stopGate.baseline}`);
  if (stopGate.continueRun !== undefined) entries.push(`  continueRun: ${stopGate.continueRun}`);
  if (entries.length === 0) {
    // Empty overlay: emit the empty mapping explicitly so the
    // round-trip preserves it (parse accepts `stopGate: {}`).
    lines.push('stopGate: {}');
    return;
  }
  lines.push('stopGate:', ...entries);
}

function appendBudgets(lines: string[], profile: ProjectProfile): void {
  if (!profile.budgets) return;
  if (profile.budgets.runMinutes === undefined) {
    // Empty overlay: emit the empty mapping explicitly so the
    // round-trip preserves it (parse accepts `budgets: {}`).
    lines.push('budgets: {}');
    return;
  }
  lines.push('budgets:');
  lines.push(`  runMinutes: ${profile.budgets.runMinutes}`);
}

function appendApprovals(lines: string[], profile: ProjectProfile): void {
  if (!profile.approvals) return;
  const { allowAlways, allowAgentRelayed } = profile.approvals;
  lines.push('approvals:');
  lines.push(`  allowAlways: [${allowAlways.map(quoteYamlSingle).join(', ')}]`);
  lines.push(`  allowAgentRelayed: [${allowAgentRelayed.map(quoteYamlSingle).join(', ')}]`);
}

function appendRouting(lines: string[], profile: ProjectProfile): void {
  if (!profile.routing) return;
  const { mode, defaultModel, defaultEffort, costCeilingUnits, minSamples } = profile.routing;
  const keys = [
    mode !== undefined ? `  mode: ${mode}` : null,
    defaultModel !== undefined ? `  defaultModel: ${defaultModel}` : null,
    defaultEffort !== undefined ? `  defaultEffort: ${defaultEffort}` : null,
    costCeilingUnits !== undefined ? `  costCeilingUnits: ${costCeilingUnits}` : null,
    minSamples !== undefined ? `  minSamples: ${minSamples}` : null,
  ].filter((line): line is string => line !== null);
  if (keys.length === 0) {
    // Empty overlay: emit the empty mapping so the round-trip keeps the section (parse accepts `routing: {}`).
    lines.push('routing: {}');
    return;
  }
  lines.push('routing:', ...keys);
}

function appendVerification(lines: string[], verification: Verification | undefined): void {
  const strength = verification?.strength;
  const quickChecks = verification?.quickChecks;
  if (!strength && !quickChecks) return;
  lines.push('verification:');
  if (strength) appendStrength(lines, strength);
  if (quickChecks?.length) appendQuickChecks(lines, quickChecks);
}

function appendStrength(lines: string[], s: Strength): void {
  lines.push('  strength:');
  lines.push(`    enabled: ${s.enabled}`);
  lines.push(`    threshold: ${s.threshold}`);
  lines.push(`    budgetMs: ${s.budgetMs}`);
  lines.push(`    scope: ${s.scope}`);
  lines.push(`    gateMode: ${s.gateMode}`);
}

function appendQuickChecks(lines: string[], rules: readonly QuickCheck[]): void {
  lines.push('  quickChecks:');
  for (const r of rules) {
    lines.push(`    - pattern: ${quoteYamlSingle(r.pattern)}`);
    lines.push(`      command: [${r.command.map(quoteYamlSingle).join(', ')}]`);
  }
}
