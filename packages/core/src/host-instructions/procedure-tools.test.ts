// packages/core/src/host-instructions/procedure-tools.test.ts
import { describe, expect, it } from 'vitest';
import { HOST_IDS, protocolBlock } from './index.js';

// Hosts reach Rails intelligence only through the kit's kit_code_* tools. The raw rfe_* tools sit behind the
// kit's broker, and the graph refresh is reserved to the kit lifecycle, so a procedure that names them sends agents
// to calls the broker refuses.
describe('shared agent procedure names the supported code-intelligence tools', () => {
  it.each(HOST_IDS)('%s procedure uses kit_code_* and never names a raw rfe_* tool', (host) => {
    const text = protocolBlock(host);
    expect(text).toContain('kit_code_context');
    expect(text).toContain('kit_code_changed_impact');
    expect(text).not.toMatch(/\brfe_[a-z_]+/);
  });
});
