// packages/cli/src/application/agent/gateway/persist.ts
//
// Per-execution persistence queue. Event arrivals, the terminal result, and
// late drain reports all write the SAME record file; concurrent writes would
// race on the tmp file. Saves for one execution are strictly serialized —
// last enqueued state wins on disk.

import { Errors, type KitError } from '@agentic-sdlc-kit/contracts';
import { saveExecution, type StoredAgentExecution } from '../execution-store.js';

export function createPersister(
  projectRoot: string,
): (execution: StoredAgentExecution) => Promise<KitError | undefined> {
  const queues = new Map<string, Promise<void>>();
  return async (execution: StoredAgentExecution): Promise<KitError | undefined> => {
    const previous = queues.get(execution.executionId) ?? Promise.resolve();
    let report: (error: KitError | undefined) => void = () => undefined;
    const settled = new Promise<KitError | undefined>((resolve) => {
      report = resolve;
    });
    const chained = previous.then(async () => {
      try {
        await saveExecution(projectRoot, execution);
        report(undefined);
      } catch (e) {
        report(
          Errors.internal(`Failed to persist agent execution ${execution.executionId}: ${String(e)}`),
        );
      }
    });
    queues.set(execution.executionId, chained);
    return settled;
  };
}
