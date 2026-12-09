// packages/core/src/specification/import-spec-kit.ts
//
// Converts a GitHub Spec Kit `spec.md` into the kit's SPEC.md markdown, so a team that already
// wrote specs there can run the evidence-gated loop without rewriting them. The result is a
// starting point: fields Spec Kit has no equivalent for are marked as such, never invented.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

const NOT_IN_SOURCE = (source: string): string =>
  `Not stated in the ${source} source; confirm before starting work.`;
const SPEC_KIT = 'Spec Kit';
export const FEATURE_ID = /^[A-Z]+-[0-9]{3,}$/;
const CLARIFICATION = /\[NEEDS CLARIFICATION:\s*([^\]]+)\]/g;

export interface SpecKitImportOptions {
  /** Kit feature id (FEATURE-NNN). Defaults to the number in the Spec Kit branch name. */
  readonly id?: string;
}

export interface UserStory {
  readonly title: string;
  readonly scenarios: string[];
}

/** Text under the first heading whose title starts with `title`, up to the next heading of the same or higher level. */
export function sectionBody(md: string, level: number, title: string): string {
  const lines = md.split('\n');
  const heading = new RegExp(`^#{${level}}\\s+(.*)$`);
  const start = lines.findIndex((l) =>
    heading.exec(l)?.[1]?.trim().toLowerCase().startsWith(title),
  );
  if (start === -1) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => new RegExp(`^#{1,${level}}\\s`).test(l));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
}

export function listItems(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) =>
      l
        .replace(/^[-*]\s+/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .trim(),
    )
    .filter((l) => l !== '' && !/^\[.*\]$/.test(l));
}

function stripBold(text: string): string {
  return text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
}

function parseUserStories(md: string): UserStory[] {
  const stories: UserStory[] = [];
  const parts = md.split(/^### User Story \d+\s*-\s*/m).slice(1);
  for (const part of parts) {
    const title = (part.split('\n')[0] ?? '').replace(/\(Priority:[^)]*\)/, '').trim();
    const scenarios = part
      .split('\n')
      .filter((l) => /^\d+\.\s+\*\*Given\*\*/.test(l.trim()))
      .map((l) => stripBold(l.replace(/^\s*\d+\.\s*/, '')));
    stories.push({ title, scenarios });
  }
  return stories;
}

function resolveId(md: string, explicit: string | undefined): string | undefined {
  if (explicit !== undefined) return explicit;
  const branch = /\*\*Feature Branch\*\*:\s*`?(\d+)-/.exec(md);
  return branch?.[1] ? `FEATURE-${branch[1].padStart(3, '0')}` : undefined;
}

function idStatements(items: string[], prefix: string): string[] {
  return items.map((item, i) =>
    /^[A-Z]+-\d+:/.test(item) ? item : `${prefix}-${String(i + 1).padStart(3, '0')}: ${item}`,
  );
}

export function bulletList(items: string[], empty: string): string {
  return (items.length > 0 ? items : [empty]).map((i) => `- ${i}`).join('\n');
}

export interface ImportedSpec {
  readonly outOfScope: string[];
  /** Where the spec came from, for the "Not stated" markers (for example "Spec Kit"). */
  readonly source: string;
  readonly id: string;
  readonly title: string;
  readonly input: string;
  readonly stories: UserStory[];
  readonly requirements: string[];
  readonly acceptance: string[];
  readonly edgeCases: string[];
  readonly assumptions: string[];
  readonly clarifications: string[];
}

function extractSpec(md: string, id: string, title: string): ImportedSpec {
  const stories = parseUserStories(md);
  const requirementItems = listItems(sectionBody(md, 3, 'functional requirements'));
  const scenarioCriteria = stories.flatMap((s, i) =>
    s.scenarios.map((text, j) => `ACC-US${i + 1}-${j + 1}: ${text}`),
  );
  return {
    source: SPEC_KIT,
    outOfScope: [],
    id,
    title,
    input:
      /\*\*Input\*\*:\s*User description:\s*"?([^"\n]+)"?/.exec(md)?.[1]?.trim() ??
      NOT_IN_SOURCE(SPEC_KIT),
    stories,
    requirements: idStatements(
      requirementItems.map((r) => r.replace(CLARIFICATION, '[unclear: $1]')),
      'FR',
    ),
    acceptance: [
      ...scenarioCriteria,
      ...idStatements(listItems(sectionBody(md, 2, 'success criteria')), 'SC'),
    ],
    edgeCases: listItems(sectionBody(md, 3, 'edge cases')),
    assumptions: listItems(sectionBody(md, 2, 'assumptions')),
    clarifications: [...md.matchAll(CLARIFICATION)].map((m) => (m[1] ?? '').trim()),
  };
}

export function renderKitSpec(spec: ImportedSpec): string {
  const notStated = NOT_IN_SOURCE(spec.source);
  const questions = spec.clarifications.map(
    (q, i) => `- Q-${String(i + 1).padStart(3, '0')}: ${q}`,
  );
  const sections: ReadonlyArray<readonly [string, string]> = [
    ['Overview', spec.input],
    ['Problem', spec.input],
    [
      'Scope\n### In Scope',
      bulletList(
        spec.stories.map((s) => s.title),
        notStated,
      ),
    ],
    ['Out of Scope', bulletList(spec.outOfScope, notStated)],
    ['Actors', ''],
    ['Functional Requirements', bulletList(spec.requirements, notStated)],
    ['Non-Functional Requirements', ''],
    ['Acceptance Criteria', bulletList(spec.acceptance, notStated)],
    ['Edge Cases', bulletList(spec.edgeCases, notStated)],
    ['Dependencies', bulletList(spec.assumptions, notStated)],
    ['Risks', ''],
    ['Open Questions', questions.join('\n')],
  ];
  const heading = (name: string): string =>
    name === 'Out of Scope' ? `### ${name}` : `## ${name}`;
  return [
    `# ${spec.id}: ${spec.title}`,
    '',
    `<!-- Imported from ${spec.source}. Review the fields marked "Not stated". -->`,
    '',
    ...sections.flatMap(([name, body]) => [heading(name), body, '']),
  ].join('\n');
}

/** Converts Spec Kit spec markdown to kit SPEC.md markdown. */
export function convertSpecKitSpec(
  source: string,
  options: SpecKitImportOptions = {},
): Result<string> {
  // Spec files edited on Windows use CRLF; a stray \r would stay in titles and break heading matches.
  const md = source.replace(/\r\n?/g, '\n');
  const title = /^#\s+Feature Specification:\s*(.+)$/m.exec(md)?.[1]?.trim();
  const id = resolveId(md, options.id);
  if (id !== undefined && !FEATURE_ID.test(id)) {
    return {
      ok: false,
      error: Errors.specInvalid(
        `Feature id '${id}' must look like FEATURE-NNN (letters, dash, 3+ digits).`,
      ),
    };
  }
  if (title === undefined || id === undefined) {
    return {
      ok: false,
      error: Errors.specInvalid(
        'Not a Spec Kit spec: expected "# Feature Specification: <title>" and a "**Feature Branch**: `NNN-name`" line ' +
          '(or pass --id FEATURE-NNN).',
      ),
    };
  }
  return { ok: true, value: renderKitSpec(extractSpec(md, id, title)) };
}
