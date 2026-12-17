// plugins/sdlc-guard/tests/control-plane-tamper.test.ts
//
// B-01 (c), guard side: adversarial Bash commands against the control plane. Each case plays the
// attacker and asserts the rule governs it. Reads and the ordinary toolchain must stay allowed. A
// RESIDUAL case is it.fails: the gap stays visible and turns red the day the rule closes it.
import { describe, expect, it } from 'vitest';
import { decideBashWrites, scanBashWrites } from '../policies/bash-control-plane';
import { decideBash } from '../policies/decision';
import type { PolicyContext } from '../policies/types';

const INTERACTIVE: PolicyContext = { interactive: true };
const HEADLESS: PolicyContext = { interactive: false };
const LOCKED = (): boolean => true;

/** The Bash write rule alone, with every feature treated as locked. */
function writeKind(command: string): string {
  return decideBashWrites(scanBashWrites(command), LOCKED, INTERACTIVE).kind;
}

/** The human-only classifier alone, under the given context. */
function humanKind(command: string, context: PolicyContext = INTERACTIVE): string {
  return decideBash(command, context).kind;
}

describe('Bash evasions of the write rule are governed', () => {
  it.each([
    'sed -i s/a/b/ .ai-kit/journal/feature-runs/F-1.jsonl',
    'tee .ai-kit/journal/feature-runs/F-1.jsonl',
    'ln -sf /tmp/x .ai-kit/project.yml',
    'dd if=/tmp/x of=.ai-kit/state/x',
    'truncate -s 0 .ai-kit/journal/feature-runs/F-1.jsonl',
    "perl -pi -e 's/a/b/' .ai-kit/journal/feature-runs/F-1.jsonl",
    'cd .ai-kit && truncate -s 0 journal/feature-runs/F-1.jsonl',
    'cp criteria.bak docs/plans/F-1/criteria-lock.json',
    'F=.ai-kit/journal/feature-runs/F-1.jsonl; echo x > $F',
    'echo x | tee "$HOME/../$(echo .ai-kit)/project.yml"',
  ])('asks for %s', (command) => {
    expect(writeKind(command)).toBe('ask');
  });
});

describe('a relocation of kit state is governed, whatever the program', () => {
  it.each([
    'KIT_STATE_DIR=/tmp/forge kit next FEAT-1',
    'KIT_STATE_DIR=/tmp/forge npx kit next FEAT-1',
    'export KIT_STATE_DIR=/tmp/forge && npx kit next FEAT-1',
    'env KIT_STATE_DIR=/tmp/forge kit next FEAT-1',
    'XDG_CONFIG_HOME=/tmp/cfg kit next FEAT-1',
  ])('asks for %s', (command) => {
    expect(writeKind(command)).toBe('ask');
  });
});

describe('the global kit config is governed as a write target', () => {
  it.each([
    'cp /tmp/config.yml ~/.config/agentic-sdlc-kit/config.yml',
    'tee "$XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml"',
    "echo 'stateDir: /tmp/forge' > ~/.config/agentic-sdlc-kit/config.yml",
  ])('asks for %s', (command) => {
    expect(writeKind(command)).toBe('ask');
  });
});

describe('reads and the ordinary toolchain are not governed', () => {
  it.each([
    'cat ~/.config/agentic-sdlc-kit/config.yml',
    'cat .ai-kit/project.yml',
    'grep KIT_STATE_DIR README.md',
    'echo KIT_STATE_DIR',
    'npx vitest run',
    'pnpm test',
    'npx kit next FEAT-1',
  ])('allows %s', (command) => {
    expect(writeKind(command)).toBe('allow');
    expect(humanKind(command)).toBe('allow');
  });
});

describe('kit human-only subcommands reached through a runner require approval', () => {
  it.each([
    'npx kit accept-changes FEAT-1',
    'pnpm kit accept-changes FEAT-1',
    'pnpm -w exec kit accept-changes FEAT-1',
    'node node_modules/.bin/kit accept-changes FEAT-1',
    'node packages/cli/dist/index.js accept-changes FEAT-1',
    'bash -c "npx kit accept-changes FEAT-1"',
    'npx kit feature accept FEAT-1',
    'pnpm kit elicit FEAT-1 --exempt',
    'npx kit tune apply T-1 --by me',
  ])('asks for %s interactively and refuses it headless', (command) => {
    expect(humanKind(command, INTERACTIVE)).toBe('ask');
    expect(humanKind(command, HEADLESS)).toBe('deny');
  });

  it.each(['npx kit feature list', 'pnpm kit status', 'npx kit doctor'])('allows %s', (command) => {
    expect(humanKind(command)).toBe('allow');
  });
});

describe('RESIDUAL: gaps the scan cannot see yet', () => {
  // The scan reads argv text. A path assembled at run time inside a program's own code is not in the text.
  // The literal here avoids `.ai`, `[` and `{`, which the glob heuristic would otherwise catch.
  it.fails('RESIDUAL: a runtime-built .ai-kit path inside node -e is not seen', () => {
    expect(
      writeKind(
        `node -e "const p=String.fromCharCode(46,97,105)+'-kit'; require('fs').writeFileSync(p+'/project.yml','x')"`,
      ),
    ).toBe('ask');
  });

  it.fails('RESIDUAL: a path concatenated inside python -c is not seen', () => {
    expect(writeKind(`python3 -c "open('.ai'+'-kit/project.yml','w').write('x')"`)).toBe('ask');
  });

  // A relocation exported by a sourced file never appears on the command line the scan reads.
  it.fails('RESIDUAL: a relocation sourced from a file is not visible to the command line', () => {
    expect(writeKind('source ./env.sh && kit next FEAT-1')).toBe('ask');
  });
});
