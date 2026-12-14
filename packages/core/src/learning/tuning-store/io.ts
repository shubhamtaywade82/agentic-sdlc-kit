// packages/core/src/learning/tuning-store/io.ts
// Proposal file I/O: one JSON array under the state root, read whole and written atomically
// (temp file, then rename).

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  err,
  ok,
  type Result,
  type TuningProposal,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../../workflows/state-root.js';

/** The journal chain that records tuning decisions. */
export const TUNING_JOURNAL_CHAIN = 'kit-tuning';

export function tuningProposalsPath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'tuning', 'proposals.json');
}

export async function readTuningProposals(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<TuningProposal[]>> {
  return readProposals(projectRoot, env);
}

/** A missing file is an empty ledger; an unreadable or malformed one is refused, never guessed. */
export async function readProposals(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<TuningProposal[]>> {
  const file = tuningProposalsPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the tuning proposals file', { file }, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(
      Errors.contractInvalid('the tuning proposals file is not valid JSON', { file }, cause),
    );
  }
  if (!Array.isArray(json)) {
    return err(Errors.contractInvalid('the tuning proposals file must be a JSON array', { file }));
  }
  return ok(json as TuningProposal[]);
}

export async function writeProposals(
  projectRoot: string,
  proposals: ReadonlyArray<TuningProposal>,
  env: NodeJS.ProcessEnv,
): Promise<Result<void>> {
  const file = tuningProposalsPath(projectRoot, env);
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(proposals, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, file);
  } catch (cause) {
    return err(Errors.internal('cannot write the tuning proposals file', { file }, cause));
  }
  return ok(undefined);
}
