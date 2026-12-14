// scripts/check-architecture/package-check.ts
// Checks one registered package: every TypeScript file it owns must satisfy its allow-list.

import { fileImportViolations } from './imports.js';
import { collectPackageFiles } from './scan.js';
import type { Pkg, Violation } from './types.js';

export async function checkPackage(pkg: Pkg, root: string): Promise<Violation[]> {
  const files = await collectPackageFiles(pkg.dir);
  if (files.length === 0) {
    return [
      {
        pkg: pkg.name,
        file: pkg.dir,
        importStatement: '',
        reason: 'no src/, hooks/, policies/, or tests/ TypeScript files found',
      },
    ];
  }
  const violations: Violation[] = [];
  for (const file of files) {
    violations.push(...(await fileImportViolations(pkg, file, root)));
  }
  return violations;
}
