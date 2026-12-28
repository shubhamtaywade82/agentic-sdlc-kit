import { describe, expect, it } from 'vitest';
import type { CodeIntelligenceToolCaller } from '@agentic-sdlc-kit/contracts';
import { RailsFlowExplorerProvider } from './rails-flow-provider.js';

/** rfe-mcp 0.9.0 and older list a caller that their source check added under a `source-reference:` id. */
const byPath = (file: string) => ({
  id: `source-reference:${file}`,
  kind: 'file',
  label: file,
  file,
  verification: 'confirmed',
});

/** A caller listed under the class or file it holds. */
const byClass = (id: string, file: string) => ({
  id,
  kind: id.split(':')[0],
  label: id.split(':')[1],
  file,
  verification: 'confirmed',
});

/** Newer releases say which callers their source check added, whatever the id. */
const marked = (id: string, file: string) => ({ ...byClass(id, file), addedFromSource: true });

const report = (directCallers: readonly unknown[]) => ({
  repository: '/repos/shop',
  revision: 'abc1234',
  changedFiles: ['app/models/user.rb'],
  matchedSymbols: [],
  directCallers,
  transitiveCallers: [],
  relatedTests: [],
  textualReferences: [],
  unverifiedNotes: [],
  // A summary counts one query only, so the count of the merged answer cannot be taken from it.
  verification: {
    status: 'ok',
    confirmed: 0,
    unverified: 0,
    addedFromSource: 0,
    limitations: ['Static source analysis.'],
  },
});

/** Counts `addedFromSource` for one changed model, which Kit asks twice: by class name and by query. */
async function addedFromSource(byName: unknown[], byQuery: unknown[] = byName): Promise<number> {
  const answers = [report(byName), report(byQuery)];
  const caller: CodeIntelligenceToolCaller = {
    async call<T>(): Promise<T> {
      const next = answers.shift();
      if (!next) throw new Error('unexpected call');
      return next as T;
    },
  };
  const provider = new RailsFlowExplorerProvider({ caller });
  const analysis = await provider.analyzeImpact('repo-1', 'q', ['app/models/user.rb']);
  return analysis.callerVerification?.addedFromSource ?? -1;
}

describe('addedFromSource counts the callers that the source check added', () => {
  it('counts a marked caller listed under its class or file id', async () => {
    const callers = [
      marked('service:Billing', 'app/services/billing.rb'),
      marked('file:app/poros/tag_manager.rb', 'app/poros/tag_manager.rb'),
    ];
    expect(await addedFromSource(callers)).toBe(2);
  });

  it('counts a caller listed under its path, as older releases list it', async () => {
    expect(await addedFromSource([byPath('lib/boot.rb')])).toBe(1);
  });

  it('leaves out an unmarked caller', async () => {
    expect(await addedFromSource([byClass('service:Messages', 'app/services/messages.rb')])).toBe(
      0,
    );
  });

  it('leaves out a file that the other query already held', async () => {
    const file = 'app/controllers/orders_controller.rb';
    const held = byClass('controller:OrdersController', file);
    expect(await addedFromSource([byPath(file)], [held])).toBe(0);
  });

  it('counts a file once when the two queries list it under different ids', async () => {
    const file = 'app/services/billing.rb';
    expect(await addedFromSource([byPath(file)], [marked('service:Billing', file)])).toBe(1);
  });
});
