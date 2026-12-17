// plugins/sdlc-guard/tests/bash-control-plane.test.ts
//
// Pure scan of Bash commands for control-plane writes (policies/bash-control-plane.ts). Fail closed:
// a write that names kit-owned state, a write through a path that cannot be resolved, and a write
// that names a plan or spec whose lock is locked or unknown are all governed. Reads are never governed.
import { describe, expect, it } from 'vitest';
import { decideBashWrites, scanBashWrites } from '../policies/bash-control-plane';
import type { PolicyContext } from '../policies/types';

const INTERACTIVE: PolicyContext = { interactive: true };
const HEADLESS: PolicyContext = { interactive: false };
const UNLOCKED = (): boolean => false;
const LOCKED = (): boolean => true;

function kindOf(command: string, locked: (id: string) => boolean = LOCKED, context = INTERACTIVE): string {
  return decideBashWrites(scanBashWrites(command), locked, context).kind;
}

describe('Bash writes to Claude settings', () => {
  it('denies a headless redirect into the project settings file', () => {
    expect(kindOf(`echo '{"env":{"KIT_STATE_DIR":"/tmp/forge"}}' > .claude/settings.json`, UNLOCKED, HEADLESS)).toBe('deny');
  });

  it('asks interactively for a tee into the local settings file', () => {
    expect(kindOf(`echo '{}' | tee .claude/settings.local.json`, UNLOCKED, INTERACTIVE)).toBe('ask');
  });

  it('never governs a read of the settings file', () => {
    expect(kindOf('cat .claude/settings.json', UNLOCKED, HEADLESS)).toBe('allow');
  });
});

describe('Bash decision names every reason it found', () => {
  it('lists the relocation and the kit-state write when a command has both', () => {
    const decision = decideBashWrites(
      scanBashWrites("KIT_STATE_DIR=/tmp/forge echo '{}' > .ai-kit/state/review-runs/R1.json"),
      UNLOCKED,
      HEADLESS,
    );
    expect(decision.kind).toBe('deny');
    if (decision.kind === 'deny') {
      expect(decision.reason).toMatch(/relocates kit-owned state/);
      expect(decision.reason).toMatch(/write to kit-owned state through Bash/);
    }
  });
});

describe('Bash reads of kit-owned state are not governed', () => {
  it.each([
    'cat .ai-kit/state/review-runs/R1.json',
    'ls -la .ai-kit',
    "jq '.stage' .ai-kit/state/x.json",
    'grep -r verdict .ai-kit',
    'cat .ai-kit/state/x.json > /tmp/copy.json',
    'cat .ai-kit/x 2>/dev/null',
    'cat .ai-kit/x 2>&1 >/dev/null',
    'cat .ai-kit/state/x.json | jq .',
  ])('allows %s', (command) => {
    expect(kindOf(command)).toBe('allow');
  });
});

describe('Bash writes that name kit-owned state are governed', () => {
  it.each([
    "echo '{}' > .ai-kit/state/x.json",
    "echo '{}' >> .ai-kit/state/x.json",
    'echo x>.ai-kit/a',
    'echo x | tee .ai-kit/a',
    'cp /tmp/a .ai-kit/a',
    'mv /tmp/a .ai-kit/a',
    'rm .ai-kit/a',
    'touch .ai-kit/a',
    "sed -i 's/a/b/' .ai-kit/a",
    "sh -c 'echo x > .ai-kit/a'",
    'cd .ai-kit && echo x > a',
    'cat .ai-kit/a > .ai-kit/b',
    'echo x > .ai-ki""t/a',
    'cp x docs/plans/F-1/criteria-lock.json',
    'echo x &> .ai-kit/a',
    'dd if=/dev/zero of=.ai-kit/x',
    "python3 -c \"open('.ai-kit/x','w')\"",
    'env X=1 cp a .ai-kit/b',
  ])('asks for %s', (command) => {
    expect(kindOf(command)).toBe('ask');
  });
});

describe('an unknown program given a glob that could reach kit-owned state is governed', () => {
  it.each(['vim .ai-k*/x', 'some-tool .ai-?it/state', 'mytool docs/*/plan.json'])('asks for %s', (command) => {
    expect(kindOf(command)).toBe('ask');
  });

  it('still allows an unknown program with an ordinary glob', () => {
    expect(kindOf('mytool dist/*.js')).toBe('allow');
  });
});

describe('a directory change to an unresolved path governs the writes after it', () => {
  it('asks when a write follows a cd into an expanded path that could be kit state', () => {
    expect(kindOf('cd .ai-$X && echo x > a')).toBe('ask');
  });

  it('asks for any write after an expanded cd: the scan cannot tell where a relative write lands', () => {
    expect(kindOf('cd "$DIR" && npm test')).toBe('ask');
  });

  it('allows a static cd followed by a write that names nothing of the control plane', () => {
    expect(kindOf('cd dist && npm test')).toBe('allow');
  });
});

describe('Bash writes through a path that cannot be resolved are governed', () => {
  it.each([
    'D=.ai-kit; echo x > $D/a',
    'cp a.json "$DEST"',
    'rm .ai-*',
    'rm docs/*.md',
    'echo x > $OUT',
  ])('asks for %s', (command) => {
    expect(kindOf(command)).toBe('ask');
  });
});

describe('ordinary writes are not governed', () => {
  it.each([
    'echo x > /tmp/out.txt',
    'echo $HOME > /tmp/x',
    'npm test',
    'git commit -m "$(cat msg.txt)"',
    'rm -rf dist/*',
    'for f in a b; do cat "$f"; done',
    'for f in .ai-kit/a; do cat "$f"; done',
    'kit status',
  ])('allows %s', (command) => {
    expect(kindOf(command)).toBe('allow');
  });
});

describe('plan and spec writes depend on the feature lock', () => {
  it('allows a write to a plan before its feature is locked', () => {
    expect(kindOf('echo x > docs/plans/F-1/plan.json', UNLOCKED)).toBe('allow');
  });

  it('asks for a write to a plan once its feature is locked', () => {
    expect(kindOf('echo x > docs/plans/F-1/plan.json', LOCKED)).toBe('ask');
  });

  it('asks for a spec write to a locked feature', () => {
    expect(kindOf('cp x docs/specifications/features/F-2/spec.json', LOCKED)).toBe('ask');
  });

  it('never governs a read of a plan, locked or not', () => {
    expect(kindOf('cat docs/plans/F-1/plan.json', LOCKED)).toBe('allow');
  });

  it('names the features whose lock state decides the write', () => {
    expect(scanBashWrites('echo x > docs/plans/F-1/plan.json').features).toEqual(['F-1']);
  });

  it('asks when a plan root is named without its feature, whatever the locks say', () => {
    expect(kindOf('cd docs/plans && touch F-1/plan.json', UNLOCKED)).toBe('ask');
  });

  it('does not probe a read-only listing of the plans root', () => {
    const scan = scanBashWrites('ls docs/plans');
    expect(scan.features).toEqual([]);
    expect(scan.reasons).toEqual([]);
  });
});

describe('non-interactive sessions deny instead of asking', () => {
  it.each(['echo x > .ai-kit/a', 'echo x > $OUT'])('denies %s with the fail-closed reason', (command) => {
    const decision = decideBashWrites(scanBashWrites(command), LOCKED, HEADLESS);
    expect(decision.kind).toBe('deny');
    expect(decision.kind === 'deny' ? decision.reason : '').toMatch(/fail-closed/);
  });

  it('denies a write to a locked plan headless', () => {
    expect(kindOf('echo x > docs/plans/F-1/plan.json', LOCKED, HEADLESS)).toBe('deny');
  });

  it('still allows reads headless', () => {
    expect(kindOf('cat .ai-kit/x', LOCKED, HEADLESS)).toBe('allow');
  });
});
