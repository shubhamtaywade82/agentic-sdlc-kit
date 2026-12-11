import path from 'node:path';
import { defineConfig } from 'vitest/config';

// session-brief is a CLASSIC command hook: nothing here imports the
// claude-code runtime (no register.ts module). The alias exists only so
// a stray import of the ambient types resolves the same way it does in
// the kit's other plugins, keeping the vitest environment uniform.
export default defineConfig({
  resolve: {
    alias: {
      'claude-code': path.resolve(__dirname, '../../packages/mod-sdk/src/claude-code-shim.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: false,
  },
});
