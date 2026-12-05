// scripts/sdk-boundary.test.ts
//
// Negative fixtures for the MCP SDK import boundary (ADR-0029). Fixtures are source text, so the
// tree never holds a deliberate violation. The keywords and the SDK names are spliced in from
// constants, so no line of this file reads as an import the architecture check would flag.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isSdkScannedFile, sdkImportViolations, stripComments } from './sdk-boundary.js';

const CLIENT = '@modelcontextprotocol/client';
const SERVER = '@modelcontextprotocol/server';
const IMPORT_WORD = 'import';
const REQUIRE_WORD = 'require';
const BUILTIN = 'node:module';
const COMPUTED_IMPORT = `${IMPORT_WORD}(<computed>)`;
const COMPUTED_REQUIRE = `${REQUIRE_WORD}(<computed>)`;

const EXTERNAL = 'packages/cli/src/application/external-mcp/tool-broker.ts';
const EXTERNAL_TEST = 'packages/cli/src/application/external-mcp/in-memory.test.ts';
const SERVER_FILE = 'packages/cli/src/application/agent-tools/mcp-server.ts';
const SERVER_TEST = 'packages/cli/src/application/agent-tools/mcp-server.test.ts';
const CORE = 'packages/core/src/run.ts';

const clientImport = `import { Client } from '${CLIENT}';\n`;
const serverImport = `import { McpServer } from '${SERVER}';\n`;

/** The specifiers a source is flagged for, in the order the scanner reports them. */
const flagged = (relPath: string, source: string): string[] =>
  sdkImportViolations(relPath, source).map((finding) => finding.specifier);

describe('sdkImportViolations: allowed locations', () => {
  test('production code under external-mcp may import the client', () => {
    assert.deepEqual(flagged(EXTERNAL, clientImport), []);
  });

  test('tests under external-mcp may import the server', () => {
    assert.deepEqual(flagged(EXTERNAL_TEST, serverImport), []);
  });

  test('the kit MCP server and its test may import the SDK', () => {
    assert.deepEqual(flagged(SERVER_FILE, serverImport), []);
    assert.deepEqual(flagged(SERVER_TEST, clientImport), []);
  });

  test('inside the boundary a computed import is allowed, since the SDK may be imported there', () => {
    const source = `const m = await ${IMPORT_WORD}(name);\n`;
    assert.deepEqual(flagged(EXTERNAL, source), []);
  });

  test('inside the boundary a no-whitespace static import is allowed, since the SDK may be imported there', () => {
    const source = `${IMPORT_WORD}{Client}from'${CLIENT}';\n`;
    assert.deepEqual(flagged(EXTERNAL, source), []);
  });

  test('a directory that only shares the prefix is not inside the boundary', () => {
    const sibling = 'packages/cli/src/application/external-mcp-old/tool-broker.ts';
    assert.deepEqual(flagged(sibling, clientImport), [CLIENT]);
  });
});

describe('sdkImportViolations: literal specifiers', () => {
  test('flags a static import in core', () => {
    assert.deepEqual(flagged(CORE, clientImport), [CLIENT]);
  });

  test('flags an SDK import in another CLI module', () => {
    const file = 'packages/cli/src/commands/mcp.ts';
    assert.deepEqual(flagged(file, serverImport), [SERVER]);
  });

  test('flags an SDK import in a test that is not one of the two locations', () => {
    const other = 'packages/cli/src/application/agent-tools/other.test.ts';
    assert.deepEqual(flagged(other, clientImport), [CLIENT]);
  });

  test('flags an SDK import in a plugin, a mod and the contracts package', () => {
    const files = [
      'plugins/sdlc-guard/hooks/guard.ts',
      'mods/audit-visualizer/hooks/render.ts',
      'packages/contracts/src/agent/x.ts',
    ];
    for (const file of files) {
      assert.deepEqual(flagged(file, clientImport), [CLIENT], file);
    }
  });

  test('flags a re-export and a literal dynamic import', () => {
    const source = `export { Client } from '${CLIENT}';\nconst m = await ${IMPORT_WORD}('${SERVER}');\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT, SERVER]);
  });

  test('flags a sub-path import', () => {
    const source = `import { getDefaultEnvironment } from '${CLIENT}/stdio';\n`;
    assert.deepEqual(flagged(CORE, source), [`${CLIENT}/stdio`]);
  });

  test('flags a literal require of the SDK in a CommonJS module', () => {
    const source = `const client = ${REQUIRE_WORD}('${CLIENT}');\n`;
    assert.deepEqual(flagged('packages/core/src/run.cjs', source), [CLIENT]);
  });

  test('flags a bare side-effect import of the SDK, which names its module with no clause', () => {
    const source = `${IMPORT_WORD}('${CLIENT}');\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('flags a bare side-effect import of the module builtin', () => {
    const source = `${IMPORT_WORD}('${BUILTIN}');\n`;
    assert.deepEqual(flagged(CORE, source), [BUILTIN]);
  });

  test('flags a static import with no whitespace after the keyword, as a minified tree would hold', () => {
    const source = `${IMPORT_WORD}{Client}from'${CLIENT}';\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('flags a static import with no whitespace before from', () => {
    const source = `${IMPORT_WORD} {Client}from'${CLIENT}';\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('flags an export-from with no whitespace between the keywords', () => {
    const source = `export{Client}from'${SERVER}';\n`;
    assert.deepEqual(flagged(CORE, source), [SERVER]);
  });
});

describe('sdkImportViolations: forms the scanner cannot read', () => {
  test('flags a dynamic import whose specifier is a variable, in any module', () => {
    const source = `const m = await ${IMPORT_WORD}(name);\n`;
    assert.deepEqual(flagged(CORE, source), [COMPUTED_IMPORT]);
  });

  test('flags a dynamic import whose specifier is a template literal', () => {
    const source = `const m = await ${IMPORT_WORD}(\`${CLIENT}\`);\n`;
    assert.deepEqual(flagged(CORE, source), [COMPUTED_IMPORT]);
  });

  test('flags a require whose specifier is a variable', () => {
    const source = `const m = ${REQUIRE_WORD}(name);\n`;
    assert.deepEqual(flagged('packages/core/src/run.cjs', source), [COMPUTED_REQUIRE]);
  });

  test('flags a quoted specifier with a trailing expression, so a name split in two cannot smuggle the SDK', () => {
    const head = CLIENT.slice(0, 16);
    const tail = CLIENT.slice(16);
    const source = `const m = await ${IMPORT_WORD}('${head}' + '${tail}');\n`;
    assert.deepEqual(flagged(CORE, source), [COMPUTED_IMPORT]);
  });

  test('flags a quoted require with a trailing expression', () => {
    const source = `const m = ${REQUIRE_WORD}('pkg' + name);\n`;
    assert.deepEqual(flagged('packages/core/src/run.cjs', source), [COMPUTED_REQUIRE]);
  });

  test('reads a quoted argument that ends the call as a literal, however the result is used', () => {
    const source = `const m = ${REQUIRE_WORD}('zod').rules;\n`;
    assert.deepEqual(flagged('packages/core/src/run.cjs', source), []);
  });

  test('reads a quoted import with an options argument as a literal', () => {
    const source = `const m = await ${IMPORT_WORD}('zod', { with: { type: 'json' } });\n`;
    assert.deepEqual(flagged(CORE, source), []);
  });

  test('flags the module builtin, whose loader can load the SDK past the scanner', () => {
    const source = `import { createRequire } from '${BUILTIN}';\n`;
    assert.deepEqual(flagged(CORE, source), [BUILTIN]);
  });

  test('leaves an empty pair of parentheses in prose alone, since it loads nothing', () => {
    const source = '// the dynamic import() form and the require() form are both covered\n';
    assert.deepEqual(flagged(CORE, source), []);
  });
});

describe('sdkImportViolations: whitespace the parser does not need', () => {
  test('flags a static import with partial spacing, in either position', () => {
    const head = `${IMPORT_WORD} {Client} from'${SERVER}';\n`;
    const tail = `${IMPORT_WORD} {Client}from '${SERVER}';\n`;
    assert.deepEqual(flagged(CORE, head), [SERVER]);
    assert.deepEqual(flagged(CORE, tail), [SERVER]);
  });

  test('leaves prose that merely contains the keywords, even with a quoted tail', () => {
    const source = 'importantly, re-exported things come from ' + "'source'" + '\n';
    assert.deepEqual(flagged(CORE, source), []);
  });
});

describe('sdkImportViolations: comments are prose, not imports', () => {
  test('ignores an SDK import spelled out in a line comment, since a comment loads nothing', () => {
    const source = `// the guide says ${IMPORT_WORD}('${CLIENT}') is the SDK entry point\n`;
    assert.deepEqual(flagged(CORE, source), []);
  });

  test('ignores import forms in a block comment, including a computed one and the loader builtin', () => {
    const source = `/* a comment may say ${IMPORT_WORD}(name) or ${REQUIRE_WORD}('${BUILTIN}') */\n`;
    assert.deepEqual(flagged(CORE, source), []);
  });

  test('keeps a string holding // intact, so a real import on the next line is still read', () => {
    const source = `const u = 'https://example.com/page';\n${IMPORT_WORD} { Client } from '${CLIENT}';\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('follows interpolation inside a template, so a quote there does not derail the scan', () => {
    const inner = "x ${'y'} u";
    const source = 'const s = `' + inner + '`;\n' + `${IMPORT_WORD} { Client } from '${CLIENT}';\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('still flags import forms spelled inside a string literal, which is code', () => {
    const message = `const m = 'call ${IMPORT_WORD}(x) here';\n`;
    assert.deepEqual(flagged(CORE, message), [COMPUTED_IMPORT]);
  });
});

describe('sdkImportViolations: a regex interior is not a comment', () => {
  test('an escaped slash pair in a regex does not open a line comment that blanks a same-line import', () => {
    const source = `const r = /x\\/\\//; ${IMPORT_WORD} { Client } from '${CLIENT}';\n`;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('a slash or star inside a regex character class does not blank the rest of the file', () => {
    const head = `const r = /[/*]/;\n`;
    const source = head + clientImport + clientImport;
    assert.deepEqual(flagged(CORE, source), [CLIENT, CLIENT]);
  });

  test('a regex after a closing parenthesis is read to its close, so a later comment still strips', () => {
    const source = `if (x) /re/.test(y); // note\n` + clientImport;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });

  test('a slash after an identifier is division, and a comment later on that line still strips', () => {
    const source = `const a = b / c; // note\n` + clientImport;
    assert.deepEqual(flagged(CORE, source), [CLIENT]);
  });
});

describe('stripComments', () => {
  /** Collapses runs of blanks, so assertions pin structure, not an exact count of them. */
  const shape = (s: string): string => s.replace(/ +/g, ' ');

  test('blanks a line comment to end of line and keeps the newline', () => {
    assert.equal(
      shape(stripComments('const a = 1; // note\nconst b = 2;\n')),
      'const a = 1; \nconst b = 2;\n',
    );
  });

  test('blanks a block comment across lines, keeping the line breaks', () => {
    assert.equal(
      shape(stripComments('const a = 1; /* one\ntwo */ const b = 2;')),
      'const a = 1; \n const b = 2;',
    );
  });

  test('leaves a URL in a string alone, so its // is not a comment', () => {
    const source = "const u = 'https://example.com';\nconst v = 2;\n";
    assert.equal(stripComments(source), source);
  });

  test('keeps an escaped quote inside a string from opening a comment', () => {
    const source = "const s = 'it\\'s /* here */ fine';\n";
    assert.equal(stripComments(source), source);
  });

  test('follows quotes inside template interpolation, and the template still closes', () => {
    const source = 'const s = `a $' + '{' + "'b'" + '} c`;// real note\n';
    assert.equal(shape(stripComments(source)), 'const s = `a $' + '{' + "'b'" + '} c`; \n');
  });
});

describe('isSdkScannedFile', () => {
  test('covers TypeScript and JavaScript modules, which can import the SDK equally', () => {
    for (const name of ['a.ts', 'a.tsx', 'a.mts', 'a.js', 'a.mjs', 'a.cjs', 'a.jsx']) {
      assert.equal(isSdkScannedFile(name), true, name);
    }
  });

  test('leaves out files that cannot be imported as modules', () => {
    for (const name of ['a.md', 'a.json', 'a.yml', 'Makefile']) {
      assert.equal(isSdkScannedFile(name), false, name);
    }
  });
});

describe('sdkImportViolations: what is not an import', () => {
  test('ignores a package name held in a string constant', () => {
    const source = `const PINNED = '${SERVER}';\n`;
    assert.deepEqual(flagged('scripts/smoke.ts', source), []);
  });

  test('ignores imports of other packages', () => {
    assert.deepEqual(flagged(CORE, "import { z } from 'zod';\n"), []);
  });
});
