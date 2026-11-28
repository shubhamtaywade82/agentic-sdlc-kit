// packages/core/src/constitution/baseline.ts
//
// Baseline I/O (ADR-0023 §4). The baseline lives at
// .ai-kit/constitution/baseline.json and is git-tracked: accepting a
// violation is a reviewed change.
//
// A missing baseline means nothing is accepted. That is the strict default:
// absence never silently widens what passes.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  BaselineSchema,
  Errors,
  err,
  ok,
  type Baseline,
  type BaselineEntry,
  type Result,
} from '@agentic-sdlc-kit/contracts';

export const BASELINE_RELATIVE = path.join('.ai-kit', 'constitution', 'baseline.json');

export interface LoadedBaseline {
  readonly present: boolean;
  readonly entries: readonly BaselineEntry[];
}

function isNotFound(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && (cause as { code?: string }).code === 'ENOENT';
}

export async function loadBaseline(projectRoot: string): Promise<Result<LoadedBaseline>> {
  const file = path.join(projectRoot, BASELINE_RELATIVE);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if (isNotFound(cause)) return ok({ present: false, entries: [] });
    return err(Errors.internal(`cannot read baseline ${BASELINE_RELATIVE}`, {}, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid(`${BASELINE_RELATIVE}: invalid JSON`, {}, cause));
  }
  const parsed = BaselineSchema.safeParse(json);
  if (!parsed.success) {
    return err(
      Errors.contractInvalid(`${BASELINE_RELATIVE}: failed schema validation`, {
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      }),
    );
  }
  return ok({ present: true, entries: parsed.data.entries });
}

/** Writes a validated baseline atomically (tmp file, then rename). */
export async function writeBaseline(projectRoot: string, baseline: Baseline): Promise<Result<string>> {
  const parsed = BaselineSchema.safeParse(baseline);
  if (!parsed.success) {
    return err(Errors.contractInvalid('refusing to write an invalid baseline', {}, parsed.error));
  }
  const file = path.join(projectRoot, BASELINE_RELATIVE);
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(tmp, `${JSON.stringify(parsed.data, null, 2)}\n`, 'utf8');
    await fs.rename(tmp, file);
  } catch (cause) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    return err(Errors.internal(`cannot write baseline ${BASELINE_RELATIVE}`, {}, cause));
  }
  return ok(file);
}
