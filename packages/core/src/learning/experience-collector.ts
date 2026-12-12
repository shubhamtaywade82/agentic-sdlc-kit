// packages/core/src/learning/experience-collector.ts
//
// M28 Experience Collector: normalizes workflow results, verification reports,
// and human corrections into structured ExperienceRecords with secret redaction.
//
// Persistence: the collector can load from and save to .ai-kit/state/experiences.json.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  ExperienceFileSchema,
  ok,
  type ExperienceRecord,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import { describeFirstIssue, locationFailure, readStoreFile } from './store-file.js';
import { DEFAULT_REDACTION_POLICY, redactSecrets } from '../secret-guard/redactor.js';
import { kitStateRoot } from '../workflows/state-root.js';

const EXPERIENCES_FILE = 'state/experiences.json';

function experiencesPath(projectRoot: string): string {
  return path.resolve(kitStateRoot(projectRoot), EXPERIENCES_FILE);
}

/** Maximum length of a persisted failure summary (bounded evidence, not dumps). */
const FAILURE_SUMMARY_MAX_CHARS = 500;
/** Maximum length of a single check detail line inside the summary. */
const CHECK_DETAIL_MAX_CHARS = 200;

function redact(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const result = redactSecrets(text, DEFAULT_REDACTION_POLICY, 'tool-output');
  return result.redactedText;
}

function firstLine(text: string): string {
  return text.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
}

/**
 * Build a failure summary from the actual failing checks: check id plus
 * the first error line or output excerpt. This replaces the previous
 * bare status string (`"failed"`), which carried no evidence (ADR-0018).
 */
function buildFailureSummary(verification: VerificationReport | undefined): string | undefined {
  if (!verification || verification.status === 'passed') return undefined;

  const failedChecks = verification.checks.filter((c) => c.status === 'failed');
  const parts = failedChecks.map((c) => {
    const raw = c.errors?.[0] ?? c.evidence?.[0] ?? 'no output captured';
    const detail = firstLine(raw).slice(0, CHECK_DETAIL_MAX_CHARS);
    return `${c.id}: ${detail}`;
  });
  if (parts.length === 0) {
    parts.push(`${verification.status}: no failed-check detail captured`);
  }

  let summary = parts.join(' | ');
  if (summary.length > FAILURE_SUMMARY_MAX_CHARS) {
    summary = `${summary.slice(0, FAILURE_SUMMARY_MAX_CHARS)}…[truncated]`;
  }
  return redact(summary);
}

export interface CollectorInput {
  readonly workflowId: string;
  readonly featureId: string;
  readonly stack: string;
  readonly phases: Array<{ name: string; status: 'passed' | 'failed'; durationMs: number }>;
  readonly verification?: VerificationReport;
  readonly humanCorrection?: string;
}

export class ExperienceCollector {
  private readonly records: ExperienceRecord[] = [];

  record(input: CollectorInput): ExperienceRecord {
    const isSuccess =
      input.phases.every((p) => p.status === 'passed') &&
      (!input.verification || input.verification.status === 'passed');

    const record: ExperienceRecord = {
      id: `EXP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      workflowId: input.workflowId,
      featureId: input.featureId,
      stack: input.stack,
      outcome: isSuccess ? 'success' : 'failure',
      phases: input.phases,
      // Bounded, redacted evidence from the failing checks (M11 + ADR-0018).
      failureSummary: buildFailureSummary(input.verification),
      humanCorrection: redact(input.humanCorrection),
      timestamp: new Date().toISOString(),
    };

    this.records.push(record);
    return record;
  }

  list(): readonly ExperienceRecord[] {
    return [...this.records];
  }

  /**
   * Persist all experience records to .ai-kit/state/experiences.json.
   * Writes atomically (unique tmp file + rename), the way execution-store documents it:
   * the tmp name is unique per save so two concurrent kit processes can never interleave
   * their writes into one tmp path and persist a corrupt experiences.json.
   */
  async saveToDisk(projectRoot: string): Promise<void> {
    const target = experiencesPath(projectRoot);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const data = {
      schemaVersion: 1,
      records: this.records,
    };
    const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, target);
  }

  /**
   * Load experience records from .ai-kit/state/experiences.json.
   * Merges into the in-memory list (does not clear existing records).
   * Returns the number of records loaded.
   */
  async loadFromDisk(projectRoot: string): Promise<Result<number>> {
    let file: string;
    try {
      file = experiencesPath(projectRoot);
    } catch (cause) {
      return locationFailure('experience file', cause);
    }
    const read = await readStoreFile<ExperienceRecord[]>(file, (json) => {
      const parsed = ExperienceFileSchema.safeParse(json);
      return parsed.success
        ? { ok: true, value: parsed.data.records }
        : { ok: false, reason: describeFirstIssue(parsed.error) };
    });
    if (!read.ok) return read;
    const records = read.value ?? [];
    for (const record of records) this.records.push(record);
    return ok(records.length);
  }

  /**
   * Clear all records (for testing).
   */
  clear(): void {
    this.records.length = 0;
  }

  /**
   * Number of records currently stored.
   */
  get size(): number {
    return this.records.length;
  }
}
