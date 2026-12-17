// tooling/bench/lib/suite/load.ts
// Load and validate one suite file from the repository's suites directory.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseSuite } from './parse.js';
import { SuiteError, type BenchSuite } from './types.js';
import { parseYamlSubset } from './yaml.js';

/** Load and validate a suite YAML file from the suites directory. */
export async function loadSuite(root: string, name: string): Promise<BenchSuite> {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
    throw new SuiteError(`invalid suite name '${name}'`);
  }
  const file = path.join(root, 'tooling', 'bench', 'suites', `${name}.yaml`);
  const text = await fs.readFile(file, 'utf8');
  let doc: unknown;
  try {
    doc = parseYamlSubset(text);
  } catch (err) {
    throw new SuiteError(
      `${file}: invalid YAML: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return parseSuite(doc, file);
}
