import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
    // A developer's own global config must not change the state root a test expects.
    env: { XDG_CONFIG_HOME: '/nonexistent/agentic-sdlc-kit-test-config' },
  },
});
