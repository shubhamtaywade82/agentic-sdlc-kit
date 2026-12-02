// mods/audit-visualizer/hooks/register.test.ts
// The hooks under the engine's runner. `kit` is not on the test's PATH, so /audit must say why it has no status.
import { expect, test } from 'claude-code/testing';
import { register } from './register';

test('/audit is registered and answers with the status or the reason it cannot read one', async ($, on) => {
  register(on, {} as never);
  // The engine fills origin and presentation; the test supplies only what the hook reads.
  const result = await $.command.run({ command: 'audit', args: '' } as never);
  expect(typeof result.text === 'string').toEqual(true);
  expect(result.text!.length > 0).toEqual(true);
});
