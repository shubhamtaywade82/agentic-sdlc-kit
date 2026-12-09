// packages/cli/src/application/external-mcp/execution-recorder.ts
//
// Appends one execution record to the state root's external-mcp/executions.jsonl. The file is
// append-only, and .ai-kit/state/ is gitignored. A record that cannot be written makes the
// call fail closed: the broker writes `started` before it contacts a server, and it contacts
// one only after that write has succeeded.
//
// The same file is the spend ledger for approvals: an approval is spent once a `started`
// record carries its digest. Reading the ledger fails closed too. A missing file is an
// empty ledger, but a file that cannot be read or parsed refuses the call.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ExternalMcpExecutionSchema, type ExternalMcpExecution } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '@agentic-sdlc-kit/core';

/** Under the kit's state root, so it follows KIT_STATE_DIR like the other machinery state. */
export function executionLogPath(projectRoot: string): string {
  return path.join(kitStateRoot(projectRoot), 'state', 'external-mcp', 'executions.jsonl');
}

export async function appendExecution(
  projectRoot: string,
  record: ExternalMcpExecution,
): Promise<void> {
  const valid = ExternalMcpExecutionSchema.parse(record);
  const file = executionLogPath(projectRoot);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.appendFile(file, `${JSON.stringify(valid)}\n`, 'utf8');
}

/** Digests of every approval a `started` record has spent. Throws when the ledger cannot be read. */
export async function spentApprovalDigests(projectRoot: string): Promise<Set<string>> {
  let text: string;
  try {
    text = await fs.readFile(executionLogPath(projectRoot), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return new Set();
    throw err;
  }
  const spent = new Set<string>();
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    const record = JSON.parse(line) as { status?: unknown; approvalDigest?: unknown };
    if (record.status === 'started' && typeof record.approvalDigest === 'string')
      spent.add(record.approvalDigest);
  }
  return spent;
}
