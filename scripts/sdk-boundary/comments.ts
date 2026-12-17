/**
 * Removes line and block comments, leaving string and template literals intact, so prose may
 * spell out any import form in a comment without failing the gate: a comment loads nothing.
 * A `//` or `/*` inside a quoted region is content, not a comment, so a URL in a string does
 * not eat its line. Template interpolation is followed with a brace count, so a quote inside
 * `${...}` does not tilt the state. Comments inside an interpolation are left in place: the
 * scanner then still sees them, which is the conservative direction.
 *
 * A `/` that can open a regex literal is followed to its own closing `/`, honouring escapes and
 * character classes, so an escaped `\/\/` pair or a `/*` inside a class is regex content, not a
 * comment opener: a regex cannot blank its line — or, with `/*`, the rest of the file — and so
 * cannot hide a real import from the scan. The reader is not a JavaScript parser: a regex is
 * recognised only where one can start (after an operator, a keyword, or start-of-file — never
 * after an identifier, a number, or a closing quote, where a `/` is division) and only when it
 * closes on its own line. Every misread leaves text in the scan, never out of it.
 */
type Frame = { kind: 'single' | 'double' } | { kind: 'tpl' } | { kind: 'tplExpr'; depth: number };

/** A keyword after which a `/` opens a regex literal rather than division. */
const REGEX_KEYWORDS: ReadonlySet<string> = new Set([
  'await',
  'case',
  'delete',
  'do',
  'else',
  'in',
  'instanceof',
  'new',
  'of',
  'return',
  'throw',
  'typeof',
  'void',
  'yield',
]);

/**
 * Whether a `/` at this point in code can open a regex literal. After an identifier, a number,
 * or a closing quote a `/` is division; after an operator, a keyword, or start-of-file one may
 * open a regex. `)` and `}` are read as regex-opening: a misread there keeps the text in the
 * scan, and a missed regex there could have blanked real code.
 */
function regexCanStart(prev: string | undefined, prevWord: string): boolean {
  if (prev === undefined) return true;
  if (/[A-Za-z0-9_$]/.test(prev)) return REGEX_KEYWORDS.has(prevWord);
  return prev !== "'" && prev !== '"';
}

/**
 * The index just past a regex literal opened at `start`, or -1 when the line holds no closing
 * `/`: a regex cannot span lines, so a `/` that does not close on its own line is division.
 * Escapes are honoured anywhere in the literal, and `/` is plain content inside a `[...]`
 * character class, so `/x\/\//` and `/[/*]/` close on their own delimiter.
 */
function regexLiteralEnd(source: string, start: number): number {
  let i = start + 1;
  let inClass = false;
  while (i < source.length) {
    const c = source[i]!;
    if (c === '\n') return -1;
    if (c === '\\') {
      if (source[i + 1] === '\n') return -1;
      i += 2;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      i += 1;
      continue;
    }
    if (c === '[') inClass = true;
    else if (c === '/') return i + 1;
    i += 1;
  }
  return -1;
}

/** Scanner position and the last significant token, threaded through the step functions. */
interface ScanState {
  readonly source: string;
  readonly out: string[];
  readonly frames: Frame[];
  prev: string | undefined;
  prevWord: string;
  i: number;
}

/** A line comment becomes blanks up to its newline, which the code step keeps. */
function skipLineComment(st: ScanState): void {
  while (st.i < st.source.length && st.source[st.i]! !== '\n') {
    st.out.push(' ');
    st.i += 1;
  }
}

/** A block comment becomes blanks, keeping its newlines, through its closing delimiter. */
function skipBlockComment(st: ScanState): void {
  st.out.push(' ', ' ');
  st.i += 2;
  while (st.i < st.source.length) {
    if (st.source[st.i]! === '*' && st.source[st.i + 1] === '/') {
      st.out.push(' ', ' ');
      st.i += 2;
      return;
    }
    st.out.push(st.source[st.i]! === '\n' ? '\n' : ' ');
    st.i += 1;
  }
}

/** A regex literal is copied through to its own closing delimiter, never past its line. */
function copyRegexLiteral(st: ScanState): boolean {
  const end = regexLiteralEnd(st.source, st.i);
  if (end === -1) return false;
  for (let k = st.i; k < end; k += 1) st.out.push(st.source[k]!);
  st.prev = '/';
  st.prevWord = '';
  st.i = end;
  return true;
}

/** Code outside every quoted region: opens a string or template, or records the last token. */
function readCode(st: ScanState, c: string): void {
  if (c === "'") st.frames.push({ kind: 'single' });
  else if (c === '"') st.frames.push({ kind: 'double' });
  else if (c === '`') st.frames.push({ kind: 'tpl' });
  else {
    st.prevWord = /[A-Za-z0-9_$]/.test(c) ? st.prevWord + c : '';
    st.prev = c;
  }
  st.out.push(c);
  st.i += 1;
}

/** Outside every string and template: comments, regex literals, and code. */
function stepOutside(st: ScanState, c: string, next: string | undefined): void {
  if (c === '/' && next === '/') {
    skipLineComment(st);
    return;
  }
  if (c === '/' && next === '*') {
    skipBlockComment(st);
    return;
  }
  if (c === '/' && regexCanStart(st.prev, st.prevWord) && copyRegexLiteral(st)) return;
  readCode(st, c);
}

/** A closed string or template is a value: a following `/` is division, not a regex opener. */
function closeValue(st: ScanState, c: string): void {
  if (st.frames.length === 0) {
    st.prev = c;
    st.prevWord = '';
  }
}

function stepQuoted(st: ScanState, closes: string, c: string): void {
  if (c === closes) {
    st.frames.pop();
    closeValue(st, c);
  }
  st.out.push(c);
  st.i += 1;
}

function stepTemplate(st: ScanState, c: string, next: string | undefined): void {
  if (c === '$' && next === '{') {
    st.frames.push({ kind: 'tplExpr', depth: 0 });
    st.out.push(c, next);
    st.i += 2;
    return;
  }
  if (c === '`') {
    st.frames.pop();
    closeValue(st, c);
  }
  st.out.push(c);
  st.i += 1;
}

function stepInterpolation(
  st: ScanState,
  frame: { kind: 'tplExpr'; depth: number },
  c: string,
): void {
  if (c === '{') frame.depth += 1;
  else if (c === '}') {
    if (frame.depth === 0) st.frames.pop();
    else frame.depth -= 1;
  } else if (c === "'") st.frames.push({ kind: 'single' });
  else if (c === '"') st.frames.push({ kind: 'double' });
  else if (c === '`') st.frames.push({ kind: 'tpl' });
  st.out.push(c);
  st.i += 1;
}

/** Inside a frame: a backslash escape first, then the frame's own closing rules. */
function stepInside(st: ScanState, frame: Frame, c: string, next: string | undefined): void {
  if (c === '\\' && frame.kind !== 'tplExpr') {
    // An escape keeps the next character verbatim inside a string or a template.
    st.out.push(c, next ?? '');
    st.i += 2;
    return;
  }
  switch (frame.kind) {
    case 'single':
      stepQuoted(st, "'", c);
      return;
    case 'double':
      stepQuoted(st, '"', c);
      return;
    case 'tpl':
      stepTemplate(st, c, next);
      return;
    case 'tplExpr':
      stepInterpolation(st, frame, c);
      return;
  }
}

export function stripComments(source: string): string {
  // The last significant character at code position, and the identifier ending at it, so a `/`
  // can be told apart as a regex opener from division. Comments and quoted regions do not update
  // them: a regex may open right after either.
  const st: ScanState = { source, out: [], frames: [], prev: undefined, prevWord: '', i: 0 };
  while (st.i < source.length) {
    const c = source[st.i]!;
    const next = source[st.i + 1];
    const frame = st.frames.at(-1);
    if (frame === undefined) stepOutside(st, c, next);
    else stepInside(st, frame, c, next);
  }
  return st.out.join('');
}
