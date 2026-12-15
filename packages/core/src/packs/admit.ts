// packages/core/src/packs/admit.ts
//
// Admission of one manifest, judged without reference to any other pack. The stages run in order and the
// first refusal stands: the text parses; the strict schema accepts it; its id is its directory name; its
// kit range admits this kit; and its declarations agree with each other. A detection must name a stack the
// pack lists, and a command's `when` must name a tool the pack declares. Either mismatch would otherwise
// never apply, and nothing would say so.

import { parse as parseYaml } from 'yaml';
import { StackPackManifestSchema, type ProfilePack, type StackPackManifest } from '@agentic-sdlc-kit/contracts';
import {
  screen,
  type Judgement,
  type LoadedPack,
  type PackDiagnostic,
  type PackSource,
} from './pack-model.js';
import { matchesKitRange } from './version-range.js';

export function admitSource(
  src: PackSource,
  kitVersion: string,
  out: PackDiagnostic[],
): LoadedPack | undefined {
  const decoded = decodeManifest(src, out);
  if (decoded === undefined) return undefined;
  return screen(
    [decoded],
    out,
    (p) => judgeAdmission(src.dirName, p.manifest, kitVersion) ?? judgeShape(p.manifest),
  )[0];
}

function decodeManifest(src: PackSource, out: PackDiagnostic[]): LoadedPack | undefined {
  let raw: unknown;
  try {
    raw = parseYaml(src.text);
  } catch (error) {
    out.push({ source: src.source, refusal: 'yaml-invalid', message: errorText(error) });
    return undefined;
  }
  const result = StackPackManifestSchema.safeParse(raw);
  if (!result.success) {
    const message = describeIssues(result.error.issues);
    out.push({ source: src.source, refusal: 'schema-invalid', message });
    return undefined;
  }
  let profile: ProfilePack | undefined;
  if (src.profileText !== undefined) {
    try {
      profile = JSON.parse(src.profileText) as ProfilePack;
    } catch (error) {
      out.push({
        source: src.profileSource ?? src.source,
        refusal: 'json-invalid',
        message: errorText(error),
      });
      return undefined;
    }
  }
  return { source: src.source, manifest: result.data, profile };
}

function judgeAdmission(dirName: string, m: StackPackManifest, kitVersion: string): Judgement {
  if (m.id !== dirName) {
    return {
      refusal: 'id-mismatch',
      message: `directory "${dirName}" does not match id "${m.id}"`,
    };
  }
  const range = matchesKitRange(kitVersion, m.kitCompatibility);
  if (range === 'invalid') {
    const message = `kit version "${kitVersion}" or range "${m.kitCompatibility}" is not a valid comparator range`;
    return { refusal: 'kit-range-invalid', message };
  }
  if (range === 'mismatch') {
    const message = `requires kit "${m.kitCompatibility}", kit is ${kitVersion}`;
    return { refusal: 'kit-incompatible', message };
  }
  return undefined;
}

function judgeShape(m: StackPackManifest): Judgement {
  const undeclared = m.detection.map((d) => d.stack).filter((stack) => !m.stacks.includes(stack));
  if (undeclared.length > 0) {
    const message = `detects "${undeclared.join('", "')}", which the pack does not list in stacks`;
    return { refusal: 'undeclared-stack', message };
  }
  const tools = new Set(m.tools.map((t) => t.id));
  const unknown = Object.values(m.commands)
    .flat()
    .flatMap((c) => (c.when !== undefined && !tools.has(c.when) ? [c.when] : []));
  if (unknown.length > 0) {
    const message = `commands name "${unknown.join('", "')}", which the pack does not declare as tools`;
    return { refusal: 'unknown-tool', message };
  }
  return undefined;
}

interface Issue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

function describeIssues(issues: readonly Issue[]): string {
  return issues
    .map((i) => `${i.path.map((p) => String(p)).join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
