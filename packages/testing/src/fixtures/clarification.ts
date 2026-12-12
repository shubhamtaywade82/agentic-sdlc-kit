// packages/testing/src/fixtures/clarification.ts
//
// A fixture feature predates the clarification gate. The gate holds a new feature until a human answers its blocking
// questions or exempts it (`kit elicit <ID> --exempt --reason`). Workflow fixtures call this to stand in for that human
// decision, so they exercise the workflow and leave the gate to its own tests. The file layout is the one the gate
// reads; it is written here directly because this package may not import the core.

import { promises as fs } from 'node:fs';
import path from 'node:path';

export async function exemptFeatureFromClarification(root: string, featureId: string): Promise<void> {
  const file = path.join(root, 'docs', 'specifications', 'features', featureId, 'CLARIFICATION-EXEMPT.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}
