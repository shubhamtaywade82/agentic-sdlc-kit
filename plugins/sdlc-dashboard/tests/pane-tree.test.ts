import { describe, expect, it } from 'vitest';
import { renderPane, type ElementFactory } from '../src/components/pane-tree';
import { buildPaneView } from '../src/dashboard/view-model';
import { INITIAL_PANE, applyReadResult } from '../src/pane/state';
import { snapshotFixture } from './fixtures';

// Records the tree as nested strings so the layout can be asserted directly.
const recorder: ElementFactory<string> = {
  column: (children) => `column(${children.join(', ')})`,
  row: (children) => `row(${children.join(', ')})`,
  text: (text, tone, bold) => `text[${tone}${bold ? ',bold' : ''}](${text})`,
  button: ({ label, hotkey, dimmed }) => `button[${hotkey ?? '-'}${dimmed ? ',dim' : ''}](${label})`,
};

describe('renderPane', () => {
  it('lays out subtitle, tab strip, sections and refresh in that order', () => {
    const state = applyReadResult(INITIAL_PANE, { ok: true, snapshot: snapshotFixture() }, 1);
    const tree = renderPane(recorder, buildPaneView(state), { selectTab: () => {}, refresh: () => {} });
    expect(tree.startsWith('column(text[dim](agentic-sdlc-kit')).toBe(true);
    expect(tree).toContain('row(button[1](Overview), button[2,dim](Workflow), button[3,dim](Tasks), button[4,dim](Evidence))');
    expect(tree.endsWith('button[r](Refresh))')).toBe(true);
  });

  it('wires tab presses and refresh to the actions it is given', () => {
    const calls: string[] = [];
    const captured: Array<() => void> = [];
    const spy: ElementFactory<string> = {
      ...recorder,
      button: (opts) => {
        captured.push(opts.onPress);
        return recorder.button(opts);
      },
    };
    renderPane(spy, buildPaneView(INITIAL_PANE), {
      selectTab: (tab) => calls.push(`tab:${tab}`),
      refresh: () => calls.push('refresh'),
    });
    // Tabs come first (overview..evidence), refresh last.
    captured[2]?.();
    captured[captured.length - 1]?.();
    expect(calls).toEqual(['tab:tasks', 'refresh']);
  });
});
