// packages/core/src/specification/import-openspec.ts
//
// Converts an OpenSpec change (proposal.md plus its specs/**/spec.md deltas) into the kit's
// SPEC.md markdown. OpenSpec has no feature number, so the caller supplies the kit id.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import {
  FEATURE_ID,
  listItems,
  renderKitSpec,
  sectionBody,
  type ImportedSpec,
} from './import-spec-kit.js';

const OPENSPEC = 'OpenSpec';
const DELTA_HEADING = /^##\s+(ADDED|MODIFIED|REMOVED)\s+Requirements/i;

export interface OpenSpecChange {
  /** The change folder name; current OpenSpec proposals have no title heading, so it names the feature. */
  readonly name?: string;
  /** Contents of proposal.md. */
  readonly proposal: string;
  /** Contents of each specs/<capability>/spec.md in the change. */
  readonly specs: readonly string[];
}

interface DeltaRequirement {
  readonly delta: 'added' | 'modified' | 'removed';
  readonly name: string;
  readonly statement: string;
  readonly scenarios: string[];
}

function scenarioText(block: string): string {
  const name = (/^####\s+Scenario:\s*(.+)$/m.exec(block)?.[1] ?? '').trim();
  const steps = listItems(block).map((l) =>
    l.replace(/^(GIVEN|WHEN|THEN|AND)\s+/i, (k) => `${k.trim().toLowerCase()}: `),
  );
  return `${name}: ${steps.join('; ')}`.trim();
}

function parseRequirement(block: string, delta: DeltaRequirement['delta']): DeltaRequirement {
  const [head = '', ...rest] = block.split(/^####\s+Scenario:/m);
  const [nameLine = '', ...body] = head.split('\n');
  const statement = body.map((l) => l.trim()).find((l) => l !== '') ?? '';
  return {
    delta,
    name: nameLine.trim(),
    statement,
    scenarios: rest.map((r) => scenarioText(`#### Scenario:${r}`)),
  };
}

/** Requirements of one spec file, each tagged with the ADDED/MODIFIED/REMOVED section it sits in. */
function parseSpecFile(md: string): DeltaRequirement[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const found: DeltaRequirement[] = [];
  let delta: DeltaRequirement['delta'] = 'added';
  let block: string[] | undefined;
  const flush = (): void => {
    if (block) found.push(parseRequirement(block.join('\n'), delta));
    block = undefined;
  };
  for (const line of lines) {
    const heading = DELTA_HEADING.exec(line);
    if (heading || line.startsWith('### Requirement:')) flush();
    if (heading) delta = heading[1]!.toLowerCase() as DeltaRequirement['delta'];
    else if (line.startsWith('### Requirement:')) block = [line.replace('### Requirement:', '')];
    else block?.push(line);
  }
  flush();
  return found;
}

function proposalScope(md: string): { in: string[]; out: string[] } {
  const scope = sectionBody(md, 2, 'scope');
  const outAt = scope.toLowerCase().indexOf('out of scope');
  if (outAt === -1) {
    const inScope = scope === '' ? sectionBody(md, 2, 'what changes') : scope;
    return { in: listItems(inScope), out: [] };
  }
  return { in: listItems(scope.slice(0, outAt)), out: listItems(scope.slice(outAt)) };
}

function describeRequirement(r: DeltaRequirement): string {
  return r.statement === '' ? r.name : `${r.name}: ${r.statement}`;
}

/** "install-skills-globally" becomes "Install skills globally". */
function humanize(name: string | undefined): string | undefined {
  const words = name?.replace(/[-_]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : undefined;
}

/** Converts an OpenSpec change to kit SPEC.md markdown. */
export function convertOpenSpecChange(
  change: OpenSpecChange,
  options: { id: string },
): Result<string> {
  const proposal = change.proposal.replace(/\r\n?/g, '\n');
  const title = /^#\s+(?:Proposal:\s*)?(.+)$/m.exec(proposal)?.[1]?.trim() ?? humanize(change.name);
  if (title === undefined) {
    return {
      ok: false,
      error: Errors.specInvalid(
        'Not an OpenSpec change: proposal.md has no title heading and no change folder name was given.',
      ),
    };
  }
  if (!FEATURE_ID.test(options.id)) {
    return {
      ok: false,
      error: Errors.specInvalid(
        `Feature id '${options.id}' must look like FEATURE-NNN (letters, dash, 3+ digits).`,
      ),
    };
  }
  const requirements = change.specs.flatMap(parseSpecFile);
  const kept = requirements.filter((r) => r.delta !== 'removed');
  const scope = proposalScope(proposal);
  const intent = sectionBody(proposal, 2, 'intent') || sectionBody(proposal, 2, 'why');
  const overview =
    intent.trim().replace(/\s+/g, ' ') ||
    `Not stated in the ${OPENSPEC} source; confirm before starting work.`;
  const imported: ImportedSpec = {
    source: OPENSPEC,
    id: options.id,
    title,
    input: overview,
    stories: scope.in.map((item) => ({ title: item, scenarios: [] })),
    outOfScope: [
      ...scope.out,
      ...requirements
        .filter((r) => r.delta === 'removed')
        .map((r) => `Removes requirement: ${r.name}`),
    ],
    requirements: kept.map(
      (r, i) => `REQ-${String(i + 1).padStart(3, '0')}: ${describeRequirement(r)}`,
    ),
    acceptance: kept
      .flatMap((r) => r.scenarios)
      .map((s, i) => `ACC-${String(i + 1).padStart(3, '0')}: ${s}`),
    edgeCases: [],
    assumptions: [],
    clarifications: [],
  };
  return { ok: true, value: renderKitSpec(imported) };
}
