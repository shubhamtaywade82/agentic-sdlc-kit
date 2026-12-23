// packages/core/src/planning/control-digests.ts
//
// The digests of the three control artifacts (B-01): the plan directory, the spec directory and the
// project profile. Pure reads with no journal access; control-pins.ts decides what a digest change
// means. The digest rules live here so that a change to what is covered is one reviewable diff.
//
//   - plan: every file under docs/plans/<id>, except criteria-lock.json (the criteria gate owns it);
//   - spec: every file under docs/specifications/features/<id>, including ELICITATION.json;
//   - profile: .ai-kit/project.yml.
//
// Symbolic links are refused, never followed, so a link cannot make a pin cover a file outside it.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { digestPackFiles, readPackTree } from '../packs/tree-digest.js';
import { validateFeatureId, assertSafeIdSegment } from '../workflows/tdd-run-store.js';

export const CONTROL_ARTIFACTS = ['plan', 'spec', 'profile'] as const;
export type ControlArtifact = (typeof CONTROL_ARTIFACTS)[number];

export interface ControlDigests {
  readonly plan: string;
  readonly spec: string;
  readonly profile: string;
}

const CRITERIA_LOCK_FILE = 'criteria-lock.json';

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function refusal(message: string): Result<never> {
  return { ok: false, error: Errors.verificationFailed(message) };
}

function planDirOf(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(projectRoot, 'docs', 'plans', featureId);
}

function specDirOf(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(projectRoot, 'docs', 'specifications', 'features', featureId);
}

function profileFileOf(projectRoot: string): string {
  return path.join(projectRoot, '.ai-kit', 'project.yml');
}

/** Digest of a whole directory tree, minus the files a gate owns. Symlinks are refused, never followed. */
async function treeDigest(
  dir: string,
  artifact: ControlArtifact,
  exclude: readonly string[],
): Promise<Result<string>> {
  const tree = await readPackTree(dir);
  if (!tree.ok) {
    return refusal(
      `Cannot pin the ${artifact} at ${dir}: ${tree.refusal} (${tree.message}). A pinned ` +
        `artifact must be a plain directory of plain files.`,
    );
  }
  const files = tree.files.filter((f) => !exclude.includes(f.path));
  return { ok: true, value: digestPackFiles(files) };
}

/** Digest of the profile file. A symbolic link or a non-file refuses. */
async function profileDigest(projectRoot: string): Promise<Result<string>> {
  const file = profileFileOf(projectRoot);
  try {
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return refusal(`Cannot pin the profile at ${file}: it must be a plain file.`);
    }
    return { ok: true, value: sha256(await fs.readFile(file)) };
  } catch (err) {
    return refusal(`Cannot pin the profile at ${file}: ${(err as Error).message}`);
  }
}

/** The current digests of the three control artifacts. Any artifact that cannot be read refuses. */
export async function currentControlDigests(
  projectRoot: string,
  featureId: string,
): Promise<Result<ControlDigests>> {
  const idCheck = validateFeatureId(featureId);
  if (!idCheck.ok) return idCheck;
  const plan = await treeDigest(planDirOf(projectRoot, featureId), 'plan', [CRITERIA_LOCK_FILE]);
  if (!plan.ok) return plan;
  const spec = await treeDigest(specDirOf(projectRoot, featureId), 'spec', []);
  if (!spec.ok) return spec;
  const profile = await profileDigest(projectRoot);
  if (!profile.ok) return profile;
  return { ok: true, value: { plan: plan.value, spec: spec.value, profile: profile.value } };
}

/** The artifacts whose digest moved since the pin, in a fixed order. */
export function driftedArtifacts(pinned: ControlDigests, current: ControlDigests): ControlArtifact[] {
  return CONTROL_ARTIFACTS.filter((artifact) => pinned[artifact] !== current[artifact]);
}
