// scripts/sdk-boundary.test.ts
//
// Negative fixtures for the MCP SDK import boundary (ADR-0029). Fixtures are source text, so the
// tree never holds a deliberate violation. The SDK name is spliced in from a constant, so no line
// of this file reads as an import of the SDK, and the architecture check passes on this file.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isSdkScannedFile, sdkImportViolations } from './sdk-boundary.js';

const CLIENT = '@modelcontextprotocol/client';
const SERVER = '@modelcontextprotocol/server';

const EXTERNAL = 'packages/cli/src/application/external-mcp/tool-broker.ts';
const EXTERNAL_TEST = 'packages/cli/src/application/external-mcp/in-memory.test.ts';
const SERVER_FILE = 'packages/cli/src/application/agent-tools/mcp-server.ts';
const SERVER_TEST = 'packages/cli/src/application/agent-tools/mcp-server.test.ts';
const CORE = 'packages/core/src/run.ts';

const clientImport = `import { Client } from '${CLIENT}';\n`;
const serverImport = `import { McpServer } from '${SERVER}';\n`;

describe('sdkImportViolations: allowed locations', () => {
  test('production code under external-mcp may import the client', () => {
    assert.deepEqual(sdkImportViolations(EXTERNAL, clientImport), []);
  });

  test('tests under external-mcp may import the server', () => {
    assert.deepEqual(sdkImportViolations(EXTERNAL_TEST, serverImport), []);
  });

  test('the kit MCP server and its test may import the SDK', () => {
    assert.deepEqual(sdkImportViolations(SERVER_FILE, serverImport), []);
    assert.deepEqual(sdkImportViolations(SERVER_TEST, clientImport), []);
  });

  test('a directory that only shares the prefix is not inside the boundary', () => {
    const sibling = 'packages/cli/src/application/external-mcp-old/tool-broker.ts';
    assert.deepEqual(sdkImportViolations(sibling, clientImport), [CLIENT]);
  });
});

describe('sdkImportViolations: negative fixtures', () => {
  test('flags a static import in core', () => {
    assert.deepEqual(sdkImportViolations(CORE, clientImport), [CLIENT]);
  });

  test('flags an SDK import in another CLI module', () => {
    const file = 'packages/cli/src/commands/mcp.ts';
    assert.deepEqual(sdkImportViolations(file, serverImport), [SERVER]);
  });

  test('flags an SDK import in a test that is not one of the two locations', () => {
    const other = 'packages/cli/src/application/agent-tools/other.test.ts';
    assert.deepEqual(sdkImportViolations(other, clientImport), [CLIENT]);
  });

  test('flags an SDK import in a plugin, a mod and the contracts package', () => {
    const files = [
      'plugins/sdlc-guard/hooks/guard.ts',
      'mods/audit-visualizer/hooks/render.ts',
      'packages/contracts/src/agent/x.ts',
    ];
    for (const file of files) {
      assert.deepEqual(sdkImportViolations(file, clientImport), [CLIENT], file);
    }
  });

  test('flags a re-export and a dynamic import', () => {
    const source = `export { Client } from '${CLIENT}';\nconst m = await import('${SERVER}');\n`;
    assert.deepEqual(sdkImportViolations(CORE, source), [CLIENT, SERVER]);
  });

  test('flags a sub-path import', () => {
    const source = `import { getDefaultEnvironment } from '${CLIENT}/stdio';\n`;
    assert.deepEqual(sdkImportViolations(CORE, source), [`${CLIENT}/stdio`]);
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
    assert.deepEqual(sdkImportViolations('scripts/smoke.ts', source), []);
  });

  test('ignores imports of other packages', () => {
    assert.deepEqual(sdkImportViolations(CORE, "import { z } from 'zod';\n"), []);
  });
});
