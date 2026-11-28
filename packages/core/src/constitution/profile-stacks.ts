// packages/core/src/constitution/profile-stacks.ts
//
// The stacks a repository declares in .ai-kit/project.yml. Rule scopes that
// name a stack only apply when the repository declares it. An absent or
// unparsable profile declares none, so stack-restricted rules do not apply.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseProfileYaml } from '../project-profile/index.js';

export async function profileStacks(projectRoot: string): Promise<string[]> {
  try {
    const parsed = parseProfileYaml(
      await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8'),
    );
    return parsed.ok ? [...parsed.value.stack] : [];
  } catch {
    return [];
  }
}
