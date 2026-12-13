// packages/core/src/project-profile/serializer/commands.ts
//
// Lines inside the `commands:` block: category headers (`  test:`, `  test: ['node', '--test']`)
// and command entries (`    - ['node', '--test']`, `    - node --test`, `    - "node --test"`).
// Parser contract: an entry that looks like a command but cannot be parsed is a HARD ERROR
// with its line number, never silently dropped.

import { unquote } from '../yaml-scalars.js';
import { parseFlowArray, ProfileParseError } from './shared.js';
import type { CommandCategory, ParseState } from './state.js';

const COMMAND_CATEGORIES = new Set(['test', 'lint', 'typecheck', 'build']);
const CATEGORY_LINE = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/;

/** Read one trimmed line that sits inside the `commands:` block. */
export function readCommandsLine(
  state: ParseState,
  trimmed: string,
  lineNo: number,
  indent: number,
): void {
  const category = CATEGORY_LINE.exec(trimmed);
  const name = category?.[1];
  if (name && indent <= 3 && !trimmed.startsWith('- ')) {
    readCategoryLine(state, name, category?.[2]?.trim() ?? '', lineNo);
    return;
  }
  if (trimmed.startsWith('- ')) {
    readEntryLine(state, trimmed, lineNo);
    return;
  }
  throw new ProfileParseError(
    `line ${lineNo}: cannot parse "${trimmed}" under commands: (expected "<category>:" or "- <command>")`,
  );
}

function readCategoryLine(state: ParseState, name: string, rest: string, lineNo: number): void {
  if (!COMMAND_CATEGORIES.has(name)) {
    throw new ProfileParseError(
      `line ${lineNo}: unknown command category "${name}" (expected one of: ${[...COMMAND_CATEGORIES].join(', ')})`,
    );
  }
  const category = name as CommandCategory;
  state.currentCategory = category;
  if (!state.commands[category]) state.commands[category] = [];
  if (!rest) return;
  const flow = parseFlowArray(rest);
  if (!flow) {
    throw new ProfileParseError(
      `line ${lineNo}: cannot parse ${name} value "${rest}" (expected a list like ['node', '--test'])`,
    );
  }
  if (flow.length > 0) pushCommand(state, category, flow.map(unquote));
}

function readEntryLine(state: ParseState, trimmed: string, lineNo: number): void {
  const category = state.currentCategory;
  if (!category) {
    throw new ProfileParseError(`line ${lineNo}: command entry outside a category — "${trimmed}"`);
  }
  const rest = trimmed.slice(2).trim();
  if (!rest) throw new ProfileParseError(`line ${lineNo}: empty command entry`);
  const flow = parseFlowArray(rest);
  if (flow) {
    if (flow.length === 0) {
      throw new ProfileParseError(
        `line ${lineNo}: empty command array (remove the entry or provide a command)`,
      );
    }
    pushCommand(state, category, flow.map(unquote));
    return;
  }
  // Plain or quoted scalar: split on whitespace into an argv array.
  const argv = unquote(rest).split(/\s+/).filter(Boolean);
  if (argv.length === 0) {
    throw new ProfileParseError(`line ${lineNo}: cannot parse command entry "${rest}"`);
  }
  pushCommand(state, category, argv);
}

function pushCommand(state: ParseState, category: CommandCategory, argv: string[]): void {
  state.commands[category]!.push(argv);
}
