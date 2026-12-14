// packages/core/src/project-profile/serializer/parse.ts
//
// Parser entry point: project.yml text -> validated ProjectProfile. The strict, no-silent-drop
// parser contract is documented in ../serializer.ts.

import { Errors, type ProjectProfile, type Result } from '@agentic-sdlc-kit/contracts';
import { validateProfile } from '../validator.js';
import { parseYamlLines } from './document.js';

export function parseProfileFromYaml(yaml: string): Result<ProjectProfile> {
  try {
    const candidate = parseYamlLines(yaml);
    return validateProfile(candidate);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: Errors.profileInvalid(`Failed to parse profile YAML: ${msg}`) };
  }
}

export const parseProfileYaml = parseProfileFromYaml;
