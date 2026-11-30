// packages/core/src/improvement/kit-feedback.ts
//
// Builds, keys and stores upstream kit feedback records (ADR-0028, "kit" target). A record is
// sanitized when it is built; nothing unsanitized is ever written. Records live under the
// gitignored kit state directory of the installation and leave it only through an explicit,
// user-run submit.
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  KIT_FEEDBACK_SCHEMA_VERSION,
  KitFeedbackSchema,
  type KitFeedback,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';
import { extractErrorCode, scrubErrorText, type ScrubContext } from './scrub.js';

export interface KitFailureInput {
  readonly kitVersion: string;
  readonly command: string;
  readonly failure: KitFeedback['failure'];
  readonly exitCode: number;
  readonly message?: string;
  /** process.platform */
  readonly platform: string;
  /** process.versions.node */
  readonly nodeVersion: string;
}

type KeyFields = Pick<KitFeedback, 'kitVersion' | 'command' | 'failure' | 'errorCode' | 'errorText'>;

/** Kit-level fields only, all shown in the report, so the key adds nothing the report doesn't. */
export function feedbackKey(f: KeyFields): string {
  const material = [f.kitVersion, f.command, f.failure, f.errorCode ?? '', f.errorText ?? ''].join('\u0000');
  return createHash('sha256').update(material).digest('hex').slice(0, 16);
}

/** A validated record, or undefined when the input cannot form one (fail closed). */
export function buildKitFeedback(input: KitFailureInput, ctx: ScrubContext): KitFeedback | undefined {
  const errorText = input.message ? scrubErrorText(input.message, ctx) : undefined;
  const errorCode = input.message ? extractErrorCode(input.message) : undefined;
  const fields: KeyFields = {
    kitVersion: input.kitVersion,
    command: input.command,
    failure: input.failure,
    ...(errorCode ? { errorCode } : {}),
    ...(errorText ? { errorText } : {}),
  };
  const os = ['linux', 'darwin', 'win32'].includes(input.platform) ? input.platform : 'other';
  const parsed = KitFeedbackSchema.safeParse({
    schemaVersion: KIT_FEEDBACK_SCHEMA_VERSION,
    key: feedbackKey(fields),
    ...fields,
    exitCode: input.exitCode,
    os,
    nodeMajor: Number.parseInt(input.nodeVersion.split('.')[0] ?? '', 10),
    occurrences: 1,
  });
  return parsed.success ? parsed.data : undefined;
}

export function kitFeedbackDir(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'kit-feedback');
}

const isKey = (key: string): boolean => /^[0-9a-f]{16}$/.test(key);

/** The stored record for `key`, or undefined when absent, malformed or not a valid key. */
export async function readKitFeedback(projectRoot: string, key: string, env?: NodeJS.ProcessEnv): Promise<KitFeedback | undefined> {
  if (!isKey(key)) return undefined;
  try {
    const raw = JSON.parse(await fs.readFile(path.join(kitFeedbackDir(projectRoot, env), `${key}.json`), 'utf8'));
    const parsed = KitFeedbackSchema.safeParse(raw);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

// `kit init` does not ignore .ai-kit/state/ in the user's repository (only `kit attach` hides it),
// so the directory ignores itself: records never reach a commit, however the kit was installed.
const SELF_IGNORE = '# Kit feedback stays on this machine (ADR-0028). Never commit it.\n*\n';

/** Stores the record; a repeat of an existing key only increments its occurrence count. */
export async function recordKitFeedback(projectRoot: string, feedback: KitFeedback, env?: NodeJS.ProcessEnv): Promise<KitFeedback> {
  const existing = await readKitFeedback(projectRoot, feedback.key, env);
  const next = existing ? { ...existing, occurrences: existing.occurrences + 1 } : feedback;
  const dir = kitFeedbackDir(projectRoot, env);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, '.gitignore'), SELF_IGNORE, 'utf8');
  await fs.writeFile(path.join(dir, `${next.key}.json`), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

/** Valid stored records, most frequent first. Malformed files are skipped and never submitted. */
export async function listKitFeedback(projectRoot: string, env?: NodeJS.ProcessEnv): Promise<KitFeedback[]> {
  let names: string[];
  try {
    names = await fs.readdir(kitFeedbackDir(projectRoot, env));
  } catch {
    return [];
  }
  const keys = names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
  const records = await Promise.all(keys.map((k) => readKitFeedback(projectRoot, k, env)));
  return records.filter((r): r is KitFeedback => r !== undefined).sort((a, b) => b.occurrences - a.occurrences);
}
