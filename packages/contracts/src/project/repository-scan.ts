// packages/contracts/src/project/repository-scan.ts
//
// RepositoryScan: the read-only output of inspecting a target repository.
// Declared in M1; produced by core.discovery in M2.
//
// Scanning is read-only. The scanner MUST NOT execute any discovered
// script. See docs/security/SECURITY.md §1 and ADR-0009.

import { z } from 'zod';

export const GitStateSchema = z.object({
  /** Whether the scanned root is inside a git work tree at all. */
  isRepo: z.boolean(),
  /** Branch name; empty string when isRepo is false. */
  branch: z.string(),
  dirty: z.boolean(),
  /** HEAD commit SHA-1 (40 hex chars); empty string when isRepo is false. */
  headSha: z.string().regex(/^([0-9a-f]{40})?$/, 'headSha must be a 40-char SHA-1 or empty'),
});

export const RepositoryScanSchema = z.object({
  root: z.string().min(1),
  detectedStacks: z.array(z.string()),
  packageManagers: z.array(z.string()),
  entryPoints: z.array(z.string()),
  testFrameworks: z.array(z.string()),
  /** Lint tools whose configuration file sits at the repository root, e.g. `rubocop` for `.rubocop.yml`. */
  lintTools: z.array(z.string()).optional(),
  /** Names of the package.json scripts, so derived Node commands can be limited to scripts that exist. */
  packageScripts: z.array(z.string()).optional(),
  hasMigrations: z.boolean(),
  hasCi: z.boolean(),
  agentInstructionFiles: z.array(z.string()),
  git: GitStateSchema,
});

export type RepositoryScan = z.infer<typeof RepositoryScanSchema>;
export type GitState = z.infer<typeof GitStateSchema>;
