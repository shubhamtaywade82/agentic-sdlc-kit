// packages/cli/src/application/bootstrap/repo-detection.ts

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type RepoProfile = 'rails' | 'node-typescript' | 'monorepo' | 'platform-engineering' | 'essential';

export function detectRepoProfile(root: string): RepoProfile {
  const gemfile = path.join(root, 'Gemfile');
  if (existsSync(gemfile)) {
    try {
      if (/gem\s+['"]rails['"]/.test(readFileSync(gemfile, 'utf8'))) return 'rails';
    } catch {
      // Fall through to the next detector.
    }
  }

  const packageJsonPath = path.join(root, 'package.json');
  if (existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
        workspaces?: unknown;
        dependencies?: Record<string, unknown>;
        devDependencies?: Record<string, unknown>;
      };
      if (pkg.workspaces !== undefined) return 'monorepo';
      if (
        pkg.dependencies?.typescript !== undefined ||
        pkg.devDependencies?.typescript !== undefined ||
        existsSync(path.join(root, 'tsconfig.json'))
      ) {
        return 'node-typescript';
      }
    } catch {
      // Fall through to the next detector.
    }
  }

  if (
    existsSync(path.join(root, 'terraform')) ||
    existsSync(path.join(root, 'k8s')) ||
    existsSync(path.join(root, 'helm'))
  ) {
    return 'platform-engineering';
  }

  return 'essential';
}