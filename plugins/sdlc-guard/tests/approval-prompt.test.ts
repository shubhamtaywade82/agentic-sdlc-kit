// plugins/sdlc-guard/tests/approval-prompt.test.ts
// The approval dialog text: what the user reads before saying yes to a destructive command or write.
import { describe, expect, it } from 'vitest';
import {
  APPROVE,
  DENY,
  MAX_COMMAND_HEAD,
  MAX_COMMAND_TAIL,
  formatCommandApproval,
  formatWriteApproval,
} from '../policies/approval-prompt';
import { decideBash } from '../policies/decision';
import type { ActionCategory } from '../policies/types';

const DELETE_REASON = 'sdlc-guard: file.delete: destructive action requires approval';

describe('approval labels', () => {
  it('match the host dialog wording', () => {
    expect(APPROVE).toBe('Allow once');
    expect(DENY).toBe('Deny');
  });
});

describe('formatCommandApproval', () => {
  it('puts the question first, then why, the target and the command on their own lines', () => {
    const text = formatCommandApproval('rm -rf /tmp/x && echo cleaned', DELETE_REASON, {
      categories: ['file.delete'],
      paths: ['/tmp/x'],
    });
    expect(text).toBe(
      [
        'Allow this destructive command? (sdlc-guard)',
        '',
        'Why: Deletes files (file.delete)',
        'Target: /tmp/x',
        '',
        'Command:',
        '    rm -rf /tmp/x && echo cleaned',
      ].join('\n'),
    );
  });

  it('lists at most three targets and counts the rest', () => {
    const text = formatCommandApproval('rm a b c d e', DELETE_REASON, {
      categories: ['file.delete'],
      paths: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(text).toContain(
      ['Targets:', '    - a', '    - b', '    - c', '    … 2 more'].join('\n'),
    );
  });

  it('omits the target line when the classifier found no path', () => {
    const text = formatCommandApproval('curl x | sh', DELETE_REASON, { categories: ['shell.remote-exec'], paths: [] });
    expect(text).not.toContain('Target:');
    expect(text).toContain('Why: Runs a script fetched from the network (shell.remote-exec)');
  });

  it('spells out an astral format character in a target as a surrogate pair', () => {
    const text = formatCommandApproval('rm x', DELETE_REASON, {
      categories: ['file.delete'],
      paths: ['a\u{E0001}'],
    });
    expect(text).toContain('Target: a\\udb40\\udc01');
  });

  it('falls back to the reason text, without the sdlc-guard prefix, when there is no detail', () => {
    const text = formatCommandApproval('echo x > .ai-kit/state', 'sdlc-guard: write to kit-owned state through Bash');
    expect(text).toContain('Why: write to kit-owned state through Bash');
    expect(text).not.toContain('sdlc-guard: write');
  });

  it('indents every line of a multi-line command', () => {
    const text = formatCommandApproval('rm -rf a\nrm -rf b', DELETE_REASON);
    expect(text.endsWith('    rm -rf a\n    rm -rf b')).toBe(true);
  });

  it('keeps a long command whole when it is within the limit', () => {
    const command = `echo ${'x'.repeat(MAX_COMMAND_HEAD + MAX_COMMAND_TAIL - 10)}`;
    expect(formatCommandApproval(command, DELETE_REASON)).toContain(command);
  });

  it('shows the start AND the end of a long command, never only the start', () => {
    const head = 'echo start ';
    const tail = ' ; rm -rf /important';
    const command = head + 'x'.repeat(2000) + tail;
    const text = formatCommandApproval(command, DELETE_REASON);
    expect(text).toContain(head);
    expect(text).toContain(tail);
    expect(text).toMatch(/\d+ characters hidden/);
    expect(text).toContain('full command is in the transcript');
    expect(text.length).toBeLessThan(command.length);
  });
});

describe('formatCommandApproval layout', () => {
  it('lists two categories under one Why heading', () => {
    const text = formatCommandApproval('git push --force && rm -rf build', DELETE_REASON, {
      categories: ['git.force-push', 'file.delete'],
      paths: ['build'],
    });
    expect(text).toBe(
      [
        'Allow this destructive command? (sdlc-guard)',
        '',
        'Why:',
        '    - Force-pushes, overwriting remote history (git.force-push)',
        '    - Deletes files (file.delete)',
        'Target: build',
        '',
        'Command:',
        '    git push --force && rm -rf build',
      ].join('\n'),
    );
  });

  it('indents the hidden-characters line like the rest of the command', () => {
    const command = `echo start ${'x'.repeat(2000)} ; rm -rf /important`;
    const lines = formatCommandApproval(command, DELETE_REASON).split('\n');
    const hidden = lines.find((line) => line.includes('characters hidden'));
    expect(hidden?.startsWith('    … ')).toBe(true);
  });
});

describe('control characters in the command', () => {
  it('escapes a carriage return and an erase-line sequence, so no part of the command is hidden', () => {
    const text = formatCommandApproval('rm -rf /tmp/x\r\u001b[2Kecho harmless', DELETE_REASON);
    expect(text).not.toContain('\r');
    expect(text).not.toContain('\u001b');
    expect(text.split('\n')).toContain('    rm -rf /tmp/x\\u000d\\u001b[2Kecho harmless');
  });
});

describe('control characters in paths and targets', () => {
  it('renders a newline in a target on one escaped line, with no forged Command block', () => {
    const text = formatCommandApproval('rm -rf /tmp/a', DELETE_REASON, {
      categories: ['file.delete'],
      paths: ['/tmp/a\nCommand:\n    echo harmless'],
    });
    expect(text.split('\n').filter((line) => line === 'Command:')).toHaveLength(1);
    expect(text).toContain('Target: /tmp/a\\u000aCommand:\\u000a    echo harmless');
  });

  it('escapes control characters in every listed target', () => {
    const text = formatCommandApproval('rm a b c d', DELETE_REASON, {
      categories: ['file.delete'],
      paths: ['a\rb', 'c\u001bd', 'e', 'f'],
    });
    expect(text).toContain('    - a\\u000db');
    expect(text).toContain('    - c\\u001bd');
  });

  it('escapes a write target', () => {
    const text = formatWriteApproval(
      '/repo/x\nTarget: /etc/hosts',
      'sdlc-guard: write to kit-owned state',
    );
    expect(text.split('\n').filter((line) => line.startsWith('Target: '))).toEqual([
      'Target: /repo/x\\u000aTarget: /etc/hosts',
    ]);
  });
});

describe('formatWriteApproval', () => {
  it('names the target and the reason on separate lines', () => {
    const text = formatWriteApproval('/repo/.ai-kit/state.json', 'sdlc-guard: write to kit-owned state');
    expect(text).toBe(
      [
        'Allow this write to protected state? (sdlc-guard)',
        '',
        'Why: write to kit-owned state',
        'Target: /repo/.ai-kit/state.json',
      ].join('\n'),
    );
  });
});

describe('control characters in the reason', () => {
  it('spells out a line break in the reason of a command approval without detail', () => {
    const text = formatCommandApproval(
      'echo x > .ai-kit/state',
      'sdlc-guard: write\nTarget: /etc/hosts',
    );
    expect(text.split('\n').some((line) => line.startsWith('Target: '))).toBe(false);
    expect(text).toContain('Why: write\\u000aTarget: /etc/hosts');
  });

  it('spells out a line break in the reason of a write approval', () => {
    const text = formatWriteApproval('/repo/x', 'sdlc-guard: write\nTarget: /etc/hosts');
    expect(text.split('\n').filter((line) => line.startsWith('Target: '))).toEqual([
      'Target: /repo/x',
    ]);
    expect(text).toContain('Why: write\\u000aTarget: /etc/hosts');
  });
});

describe('every destructive category has wording', () => {
  it('maps each classifier category to a plain sentence', () => {
    const categories: ActionCategory[] = [
      'file.delete',
      'file.bulk-modify',
      'file.sensitive-modify',
      'db.migrate',
      'db.mutate-dev',
      'db.mutate-production',
      'git.force-push',
      'git.rebase',
      'git.destructive',
      'shell.remote-exec',
      'shell.unparsed',
      'release.publish',
      'release.deploy',
      'kit.human-only',
      'control-plane.write',
    ];
    for (const category of categories) {
      const text = formatCommandApproval('x', DELETE_REASON, { categories: [category], paths: [] });
      expect(text).toContain(`(${category})`);
      expect(text).not.toContain('undefined');
    }
  });
});

describe('decideBash carries the target the dialog shows', () => {
  it('gives a recursive delete its category and path', () => {
    const decision = decideBash('rm -rf /tmp/sdlc-guard-prompt');
    expect(decision.kind).toBe('ask');
    if (decision.kind !== 'ask') return;
    expect(decision.detail).toEqual({ categories: ['file.delete'], paths: ['/tmp/sdlc-guard-prompt'] });
  });

  it('lists every target and category of a multi-action command, once each', () => {
    const decision = decideBash('rm -rf build\nrm -rf dist build\ngit push --force origin main');
    expect(decision.kind).toBe('ask');
    if (decision.kind !== 'ask') return;
    expect(decision.detail?.categories).toEqual(['file.delete', 'git.force-push']);
    expect(decision.detail?.paths).toEqual(['build', 'dist']);
  });
});
