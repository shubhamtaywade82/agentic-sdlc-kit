// scripts/docs-currency.ts
//
// Docs currency rule (KIT-022). ARCHITECTURE.md and WORKFLOWS.md are the two documents a reader
// opens first, and both drifted: they described release 0.1 while carrying a "current" label, and
// linked to a docs/archive/ directory that did not exist. This rule ties them to the repository:
//
//   1. every docs/ path they mention outside fenced code exists;
//   2. ARCHITECTURE.md names every workspace directory (packages/, plugins/, mods/, workflows/)
//      and every default `kit` command the dispatcher registers;
//   3. WORKFLOWS.md names every WorkflowMode value from packages/contracts;
//   4. neither carries milestone-era status lines or a hard-coded CLI version.
//
// It runs in test:tooling (scripts/docs-currency.test.ts) and as `pnpm run docs:check`.
// Exit codes: 0 current, 1 drift found (problems printed to stderr).

import { existsSync, readdirSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ARCHITECTURE_DOC = 'docs/architecture/ARCHITECTURE.md';
export const WORKFLOWS_DOC = 'docs/workflows/WORKFLOWS.md';
const DISPATCHER = 'packages/cli/src/application/dispatcher.ts';
const WORKFLOW_CONTRACT = 'packages/contracts/src/workflow/workflow.ts';
const WORKSPACE_DIRS = ['packages', 'plugins', 'mods', 'workflows'] as const;

// Lines that only made sense while the documents described release 0.1.
const STALE_MARKERS: ReadonlyArray<RegExp> = [
  /\bM1 (surface|commands)\b/,
  /\(M18 ready, M1 declared\)/,
  /The M1 adapter is a \*\*boundary declaration\*\*/,
  /`kit --version`[^\n]*prints `\d+\.\d+\.\d+`/,
];

function stripFencedCode(markdown: string): string {
  return markdown.replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, '');
}

/** docs/ paths mentioned outside fenced code, without templated ones (`<id>`, `*`). */
export function docPathsIn(markdown: string): string[] {
  const found: string[] = [];
  for (const match of stripFencedCode(markdown).matchAll(/(?<![\w/.-])docs\/[^\s`'")\]§,;]*/g)) {
    const raw = match[0];
    if (raw.includes('<') || raw.includes('*')) continue;
    const trimmed = raw.replace(/[.:]+$/, '').replace(/\/+$/, '');
    if (trimmed !== 'docs') found.push(trimmed);
  }
  return found;
}

/** Default commands the CLI dispatcher registers (`if (!registry.get('x'))` lines). */
export function commandNamesIn(dispatcherSource: string): string[] {
  const names: string[] = [];
  for (const m of dispatcherSource.matchAll(/if \(!registry\.get\('([a-z][a-z-]*)'\)\)/g)) {
    names.push(m[1] as string);
  }
  return names;
}

/** Values of `export const <name> = z.enum([...])`. */
export function enumValuesIn(source: string, name: string): string[] {
  const m = new RegExp(`${name}\\s*=\\s*z\\.enum\\(\\[([^\\]]*)\\]`).exec(source);
  if (!m) return [];
  return [...(m[1] as string).matchAll(/'([^']+)'/g)].map((v) => v[1] as string);
}

/** Names the document never mentions in the given form. */
export function missingMentions(
  markdown: string,
  names: ReadonlyArray<string>,
  form: (name: string) => string,
): string[] {
  return names.filter((n) => !markdown.includes(form(n)));
}

/** Milestone-era status lines and hard-coded CLI versions. */
export function staleMarkersIn(markdown: string): string[] {
  return markdown
    .split('\n')
    .filter((line) => STALE_MARKERS.some((re) => re.test(line)))
    .map((line) => line.trim());
}

function workspaceEntries(root: string, dir: string): string[] {
  const abs = path.join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs)
    .filter((name) => !name.startsWith('.') && statSync(path.join(abs, name)).isDirectory())
    .sort();
}

function pathProblems(root: string, doc: string, markdown: string): string[] {
  return docPathsIn(markdown)
    .filter((p) => !existsSync(path.join(root, p)))
    .map((p) => `${doc}: mentions ${p}, which does not exist`);
}

function architectureProblems(root: string, markdown: string, dispatcher: string): string[] {
  const problems: string[] = [];
  for (const dir of WORKSPACE_DIRS) {
    const entries = workspaceEntries(root, dir);
    for (const name of missingMentions(markdown, entries, (n) => `${dir}/${n}`)) {
      problems.push(`${ARCHITECTURE_DOC}: does not name ${dir}/${name}`);
    }
  }
  for (const cmd of missingMentions(markdown, commandNamesIn(dispatcher), (n) => `\`kit ${n}\``)) {
    problems.push(`${ARCHITECTURE_DOC}: does not list the command \`kit ${cmd}\``);
  }
  return problems;
}

/** Every drift problem in the two documents, as human-readable lines. Empty means current. */
export async function checkDocsCurrency(root: string): Promise<string[]> {
  const read = (rel: string) => readFile(path.join(root, rel), 'utf8');
  const [architecture, workflows, dispatcher, contract] = await Promise.all([
    read(ARCHITECTURE_DOC),
    read(WORKFLOWS_DOC),
    read(DISPATCHER),
    read(WORKFLOW_CONTRACT),
  ]);
  const modes = enumValuesIn(contract, 'WorkflowModeSchema');
  return [
    ...pathProblems(root, ARCHITECTURE_DOC, architecture),
    ...pathProblems(root, WORKFLOWS_DOC, workflows),
    ...architectureProblems(root, architecture, dispatcher),
    ...missingMentions(workflows, modes, (m) => `\`${m}\``).map(
      (m) => `${WORKFLOWS_DOC}: does not describe the workflow mode \`${m}\``,
    ),
    ...staleMarkersIn(architecture).map((l) => `${ARCHITECTURE_DOC}: stale line: ${l}`),
    ...staleMarkersIn(workflows).map((l) => `${WORKFLOWS_DOC}: stale line: ${l}`),
  ];
}

async function main(): Promise<number> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const problems = await checkDocsCurrency(root);
  for (const p of problems) console.error(`::error::docs-currency: ${p}`);
  if (problems.length === 0) console.log('docs currency OK');
  return problems.length === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(`::error::docs-currency: ${String(err)}`);
      process.exitCode = 1;
    },
  );
}
