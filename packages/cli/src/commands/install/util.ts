// packages/cli/src/commands/install/util.ts
// Small filesystem and hashing helpers shared by the install steps.

import { promises as fs } from 'node:fs';

export async function sha256(text: string): Promise<string> {
  const crypto = await import('node:crypto');
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
