// tools/ci-agent/src/autofix/format.ts
//
// Tier 0 of the automatic-fix policy: formatting by the repository's own prettier configuration. No model is
// involved. The configuration and the ignore file come from the DEFAULT branch, never the pull request. Only
// options that are plain values are used: a configuration with plugins or overrides is refused, because a plugin
// is code and an override can change the options per path. Prettier parses the file; it never runs it.

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as prettier from 'prettier';

/** Formatting is only attempted for file types prettier handles, and only below this size. */
const FORMATTABLE = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|css|ya?ml)$/i;
export const MAX_FORMAT_CHARS = 200_000;
const FORMAT_TIMEOUT_MS = 15_000;

export type FormatSettings =
  | { readonly ok: true; readonly options: prettier.Options; readonly ignoreText: string }
  | { readonly ok: false; readonly reason: string };

/**
 * Settings from the default branch's `.prettierrc.json` and `.prettierignore` (the ignore file may be absent).
 * A configuration that cannot be read as plain values is refused, so the formatter never guesses.
 */
export function formatSettings(
  configJson: string | null,
  ignoreText: string | null,
): FormatSettings {
  if (configJson === null)
    return { ok: false, reason: 'no .prettierrc.json on the default branch' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(configJson);
  } catch {
    return { ok: false, reason: '.prettierrc.json is not valid JSON' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, reason: '.prettierrc.json is not an object' };
  }
  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (key === 'plugins' || key === 'overrides')
      return { ok: false, reason: `.prettierrc.json uses "${key}"` };
    if (['string', 'number', 'boolean'].includes(typeof value)) options[key] = value;
    else return { ok: false, reason: `.prettierrc.json option "${key}" is not a plain value` };
  }
  return { ok: true, options: options as prettier.Options, ignoreText: ignoreText ?? '' };
}

/** Writes the ignore file to a scratch directory, so prettier applies the repository's own ignore rules. */
export class FormatterSession {
  private constructor(
    private readonly dir: string,
    private readonly options: prettier.Options,
  ) {}

  static async open(settings: Extract<FormatSettings, { ok: true }>): Promise<FormatterSession> {
    const dir = await mkdtemp(join(tmpdir(), 'ci-agent-format-'));
    await writeFile(join(dir, '.prettierignore'), settings.ignoreText, 'utf8');
    return new FormatterSession(dir, settings.options);
  }

  async close(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true });
  }

  /** True when the repository's ignore rules exclude the path (prettier decides, not this code). */
  async isIgnored(path: string): Promise<boolean> {
    const info = await prettier.getFileInfo(join(this.dir, path), {
      ignorePath: join(this.dir, '.prettierignore'),
    });
    return info.ignored;
  }

  /** Formats one file. `changed` is false when the file is already formatted, so nothing is committed for it. */
  async format(
    path: string,
    content: string,
  ): Promise<
    | { readonly changed: true; readonly content: string }
    | { readonly changed: false; readonly reason: string }
  > {
    if (!FORMATTABLE.test(path))
      return { changed: false, reason: 'not a file type the formatter handles' };
    if (content.length > MAX_FORMAT_CHARS)
      return { changed: false, reason: 'too large to format safely' };
    if (await this.isIgnored(path))
      return { changed: false, reason: 'excluded by .prettierignore' };
    let formatted: string;
    try {
      formatted = await withTimeout(
        prettier.format(content, { ...this.options, filepath: path }),
        FORMAT_TIMEOUT_MS,
      );
    } catch (err) {
      return {
        changed: false,
        reason: `prettier could not parse the file: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`,
      };
    }
    if (formatted === content) return { changed: false, reason: 'already formatted' };
    return { changed: true, content: formatted };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
