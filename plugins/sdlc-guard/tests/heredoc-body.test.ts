// plugins/sdlc-guard/tests/heredoc-body.test.ts
// #406 — a heredoc body is data, not a command. A destructive phrase inside the body must not be
// classified as a file.delete, while a command that follows the terminator, or shares the operator's
// line, is still a command and still asks.
import { describe, expect, it } from 'vitest';
import { decideBash } from '../policies/decision';

const BODY_IS_DATA = [
  "cat <<'EOF'\nrm -rf /tmp/x\nEOF",
  'cat <<EOF\nrm -r build\nEOF',
  "gh issue create --title t --body-file - <<'EOF'\n## Problem\nrm -rf dist\nEOF",
  'cat <<-EOF\n\trm -rf /tmp/x\n\tEOF',
];

const STILL_A_COMMAND = [
  // The line after the terminator is a real command.
  "cat <<'EOF'\nbody\nEOF\nrm -rf /tmp/x",
  // The operator's own line runs its command too.
  "cat <<'EOF'; rm -rf /tmp/x\nbody\nEOF",
  // A body fed to an interpreter is a script, not text.
  "sh <<'EOF'\nrm -rf /tmp/x\nEOF",
  // A body written to a file can be run later, so it is classified now.
  "cat > evil.sh <<'EOF'\nrm -rf /tmp/x\nEOF",
  // A body piped into an interpreter runs.
  "cat <<'EOF' | sh\nrm -rf /tmp/x\nEOF",
];

describe('sdlc-guard heredoc bodies (#406)', () => {
  it.each(BODY_IS_DATA)(
    'allows a destructive phrase that only appears in a heredoc body: %s',
    (cmd) => {
      expect(decideBash(cmd)).toEqual({ kind: 'allow' });
    },
  );

  it.each(STILL_A_COMMAND)('still asks for a real command beside or after a heredoc: %s', (cmd) => {
    expect(decideBash(cmd).kind).toBe('ask');
  });
});
