// packages/cli/src/application/review/preset-loader.ts
//
// Loads data-driven scanner presets, structural rules, and contract pointers
// from review-presets.json without embedding stack logic in TypeScript code.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ScannerPreset {
  readonly id: string;
  readonly argv: readonly string[];
  readonly passFiles: boolean;
  readonly requiresAny?: readonly string[];
  readonly extensions?: readonly string[];
  readonly files?: readonly string[];
  readonly optional?: boolean;
  readonly stacks: readonly string[];
}

export interface LockPairPreset {
  readonly manifest: string;
  readonly lockfile: string;
  readonly hint: string;
}

export interface ReviewPresets {
  readonly scanners: readonly ScannerPreset[];
  readonly structuralRules: {
    readonly lockPairs: readonly LockPairPreset[];
    readonly migrationPattern: string;
    readonly schemaFiles: readonly string[];
    readonly sourcePattern: string;
    readonly testPattern: string;
  };
  readonly contractPointers: ReadonlyArray<{ readonly pattern: string; readonly skill: string }>;
}

let cached: ReviewPresets | undefined;

async function resolvePresetPath(): Promise<string> {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const local = path.join(dir, 'review-presets.json');
  try {
    await fs.access(local);
    return local;
  } catch {
    return path.resolve(dir, '../../../src/application/review/review-presets.json');
  }
}

export async function loadReviewPresets(): Promise<ReviewPresets> {
  if (cached) return cached;
  const raw = await fs.readFile(await resolvePresetPath(), 'utf8');
  cached = JSON.parse(raw) as ReviewPresets;
  return cached;
}
