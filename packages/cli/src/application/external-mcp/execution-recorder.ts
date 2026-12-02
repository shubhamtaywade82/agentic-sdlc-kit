// packages/cli/src/application/external-mcp/execution-recorder.ts
//
// Appends one execution record to .ai-kit/state/external-mcp/executions.jsonl. The file is
// append-only, and .ai-kit/state/ is gitignored. A record that cannot be written makes the
// call fail closed: the broker writes `started` before it contacts a server, and it contacts
// one only after that write has succeeded.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ExternalMcpExecutionSchema, type ExternalMcpExecution } from '@agentic-sdlc-kit/contracts';

export const EXECUTION_LOG_PATH = path.join('.ai-kit', 'state', 'external-mcp', 'executions.jsonl');

export async function appendExecution(
  projectRoot: string,
  record: ExternalMcpExecution,
): Promise<void> {
  const valid = ExternalMcpExecutionSchema.parse(record);
  const file = path.join(projectRoot, EXECUTION_LOG_PATH);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.appendFile(file, `${JSON.stringify(valid)}\n`, 'utf8');
}
