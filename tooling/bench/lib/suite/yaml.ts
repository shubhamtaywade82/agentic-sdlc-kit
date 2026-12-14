// tooling/bench/lib/suite/yaml.ts
//
// Minimal YAML subset parser (same philosophy as the profile serializer in
// packages/core: clean YAML without external dependencies). Supported:
//   key: value            plain / single- / double-quoted scalars
//   key: |                block scalars (multi-line, dedented)
//   key:                  nested map (deeper indent) or nested list
//   - 'item'              list scalars
//   - key: value          list of maps (first pair on the dash line)
//   # comments, blank lines
// Anything else is a hard error with the line number — a suite that loads
// half-way is worse than one that refuses to load.

import { SuiteError } from './types.js';

interface Line {
  readonly raw: string;
  readonly text: string; // comment-stripped, right-trimmed
  readonly indent: number;
  readonly no: number;
}

function stripComment(line: string): string {
  // Only strip a # outside quotes (suite tickets legitimately contain none,
  // but being conservative costs little).
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#' && (i === 0 || line[i - 1] === ' ')) return line.slice(0, i);
  }
  return line;
}

function toLines(yaml: string): Line[] {
  return yaml
    .split('\n')
    .map((raw, i) => {
      const text = stripComment(raw).trimEnd();
      return { raw, text, indent: text.length - text.trimStart().length, no: i + 1 };
    })
    .filter((l) => l.text.trim() !== '');
}

function unquote(value: string, no: number): string {
  const t = value.trim();
  if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) {
    return t.slice(1, -1).replace(/''/g, "'");
  }
  if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
    return t.slice(1, -1).replace(/\\"/g, '"');
  }
  if (/[:#]{1}/.test(t.slice(1)) && !/^["']/.test(t) && /:($|\s)/.test(t)) {
    throw new SuiteError(`line ${no}: ambiguous plain scalar '${t}' — quote it`);
  }
  return t;
}

const KV = /^([A-Za-z][\w-]*):\s*(.*)$/;
const DASH_MAP = /^- ([A-Za-z][\w-]*):\s*(.*)$/;
const DASH_SCALAR = /^-\s+(.*)$/;

/** Type a scalar the way YAML does: plain true/false are booleans,
 * everything else stays a string (numbers are coerced by the consumer). */
function parseScalar(value: string, no: number): string | boolean {
  const t = value.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  return unquote(t, no);
}

class Parser {
  private i = 0;
  constructor(private readonly lines: Line[]) {}

  private peek(): Line | undefined {
    return this.lines[this.i];
  }

  /** Parse a block at the given indent; stops at a line with indent < min. */
  parseBlock(min: number): unknown {
    const first = this.peek();
    if (first === undefined || first.indent < min) return undefined;
    if (first.text.trimStart().startsWith('- ')) return this.parseList(first.indent);
    return this.parseMap(first.indent);
  }

  private parseMap(indent: number): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (;;) {
      const line = this.peek();
      if (line === undefined || line.indent < indent) break;
      if (line.indent > indent) {
        throw new SuiteError(`line ${line.no}: unexpected indent under a mapping`);
      }
      const m = KV.exec(line.text.trim());
      if (!m || !m[1]) {
        throw new SuiteError(`line ${line.no}: cannot parse '${line.text.trim()}'`);
      }
      out[m[1]] = this.mapValue(indent, (m[2] ?? '').trim(), line);
    }
    return out;
  }

  /** The value of a `key: rest` entry: a block scalar, a plain scalar, or a nested block. */
  private mapValue(indent: number, rest: string, line: Line): unknown {
    this.i++;
    if (rest === '|') return this.parseBlockScalar(indent);
    if (rest !== '') return parseScalar(rest, line.no);
    // Nested block (map or list) or an empty value at end of file.
    const next = this.peek();
    if (next !== undefined && next.indent > indent) return this.parseBlock(next.indent);
    if (next !== undefined && next.indent === indent && next.text.trimStart().startsWith('- ')) {
      return this.parseList(indent);
    }
    return null;
  }

  private parseList(indent: number): unknown[] {
    const items: unknown[] = [];
    for (;;) {
      const line = this.peek();
      if (line === undefined || line.indent < indent) break;
      if (line.indent > indent) {
        throw new SuiteError(`line ${line.no}: unexpected indent in a list`);
      }
      const trimmed = line.text.trim();
      if (!trimmed.startsWith('- ')) break; // not our list — caller decides
      items.push(this.listItem(indent, line, trimmed));
    }
    return items;
  }

  /** One list item: a list-of-maps entry (rewritten in place, then parsed as a map), or a scalar. */
  private listItem(indent: number, line: Line, trimmed: string): unknown {
    const dm = DASH_MAP.exec(trimmed);
    if (dm && dm[1]) {
      // List-of-maps item: first pair on the dash line, the rest of the
      // map is indented to (dash indent + 2).
      const innerIndent = indent + 2;
      this.lines[this.i] = {
        ...line,
        text: `${' '.repeat(innerIndent)}${dm[1]}: ${dm[2] ?? ''}`.trimEnd(),
        indent: innerIndent,
      };
      return this.parseMap(innerIndent);
    }
    const ds = DASH_SCALAR.exec(trimmed);
    if (!ds) {
      throw new SuiteError(`line ${line.no}: cannot parse list item '${trimmed}'`);
    }
    const scalar = (ds[1] ?? '').trim();
    this.i++;
    return scalar === '|' ? this.parseBlockScalar(indent) : parseScalar(scalar, line.no);
  }

  private parseBlockScalar(keyIndent: number): string {
    const content: string[] = [];
    let blockIndent: number | null = null;
    for (;;) {
      const line = this.peek();
      if (line === undefined || line.indent <= keyIndent) break;
      if (blockIndent === null) blockIndent = line.indent;
      if (line.indent < blockIndent) {
        throw new SuiteError(`line ${line.no}: inconsistent block scalar indent`);
      }
      content.push(line.raw.trimEnd().slice(blockIndent));
      this.i++;
    }
    // Block scalars keep their lines and end with a newline; trim the
    // trailing blank padding for stable comparisons.
    return `${content.join('\n')}\n`.trim() + '\n';
  }
}

/** Parse the YAML subset used by bench suites into a JSON value. */
export function parseYamlSubset(yaml: string): unknown {
  const lines = toLines(yaml);
  if (lines.length === 0) return undefined;
  const parser = new Parser(lines);
  return parser.parseBlock(0);
}
