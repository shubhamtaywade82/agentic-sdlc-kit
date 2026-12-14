import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function loadDevelopSkills(): Readonly<Record<string, readonly string[]>> {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const local = path.join(dir, 'develop-skills.json');
  const target = fs.existsSync(local)
    ? local
    : path.resolve(dir, '../../src/stacks/develop-skills.json');
  return JSON.parse(fs.readFileSync(target, 'utf8')) as Readonly<Record<string, readonly string[]>>;
}
