// packages/core/src/project-profile/serializer/state.ts
//
// Mutable accumulator for one parse pass over a project.yml document, and the
// assembly of the candidate object handed to validateProfile.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';

type Section<K extends keyof ProjectProfile> = NonNullable<ProjectProfile[K]>;

export type CommandCategory = keyof ProjectProfile['commands'];

/** Candidate shape for validateProfile. Optional sections are present only when written. */
export interface ParsedDocument {
  schemaVersion: number;
  name: string;
  kind?: ProjectProfile['kind'];
  strictness?: ProjectProfile['strictness'];
  stack: string[];
  commands: ProjectProfile['commands'];
  release?: Section<'release'>;
  verification?: Section<'verification'>;
  constitution?: Section<'constitution'>;
  reuseDecisions?: Section<'reuseDecisions'>;
  codeIntelligence?: Section<'codeIntelligence'>;
  review?: Section<'review'>;
  stopGate?: Section<'stopGate'>;
  budgets?: Section<'budgets'>;
  approvals?: Section<'approvals'>;
  routing?: Section<'routing'>;
}

/** State threaded through the top-level and nested line readers. */
export interface ParseState {
  schemaVersion: number;
  name: string;
  kind: ProjectProfile['kind'] | undefined;
  strictness: ProjectProfile['strictness'] | undefined;
  readonly stack: string[];
  readonly commands: ProjectProfile['commands'];
  release: Section<'release'> | undefined;
  verification: Section<'verification'> | undefined;
  constitution: Section<'constitution'> | undefined;
  reuseDecisions: Section<'reuseDecisions'> | undefined;
  codeIntelligence: Section<'codeIntelligence'> | undefined;
  review: Section<'review'> | undefined;
  stopGate: Section<'stopGate'> | undefined;
  budgets: Section<'budgets'> | undefined;
  approvals: Section<'approvals'> | undefined;
  routing: Section<'routing'> | undefined;
  inCommands: boolean;
  currentCategory: CommandCategory | null;
}

export function createParseState(): ParseState {
  return {
    schemaVersion: 1,
    // Placeholder for a document with no `name:` key. An explicit empty `name:` is
    // read as '' and fails schema validation.
    name: 'unnamed',
    kind: undefined,
    strictness: undefined,
    stack: [],
    commands: {},
    release: undefined,
    verification: undefined,
    constitution: undefined,
    reuseDecisions: undefined,
    codeIntelligence: undefined,
    review: undefined,
    stopGate: undefined,
    budgets: undefined,
    approvals: undefined,
    routing: undefined,
    inCommands: false,
    currentCategory: null,
  };
}

/** Assemble the candidate in a fixed key order; optional sections appear only when set. */
export function toParsedDocument(state: ParseState): ParsedDocument {
  return {
    schemaVersion: state.schemaVersion,
    name: state.name,
    ...(state.kind !== undefined ? { kind: state.kind } : {}),
    ...(state.strictness !== undefined ? { strictness: state.strictness } : {}),
    stack: state.stack,
    commands: state.commands,
    ...(state.release !== undefined ? { release: state.release } : {}),
    ...(state.verification !== undefined ? { verification: state.verification } : {}),
    ...(state.constitution !== undefined ? { constitution: state.constitution } : {}),
    ...(state.reuseDecisions !== undefined ? { reuseDecisions: state.reuseDecisions } : {}),
    ...(state.codeIntelligence !== undefined ? { codeIntelligence: state.codeIntelligence } : {}),
    ...(state.review !== undefined ? { review: state.review } : {}),
    ...(state.stopGate !== undefined ? { stopGate: state.stopGate } : {}),
    ...(state.budgets !== undefined ? { budgets: state.budgets } : {}),
    ...(state.approvals !== undefined ? { approvals: state.approvals } : {}),
    ...(state.routing !== undefined ? { routing: state.routing } : {}),
  };
}
