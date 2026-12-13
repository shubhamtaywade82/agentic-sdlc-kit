import { describe, expect, it } from 'vitest';
import { renderPane, type ElementFactory } from '../src/components/pane-tree';
import { buildPaneView } from '../src/dashboard/view-model';
import { INITIAL_PANE, applyReadResult, withTab } from '../src/pane/state';
import { snapshotFixture } from './fixtures';

// Records the tree as nested strings so the layout can be asserted directly.
const recorder: ElementFactory<string> = {
  column: (children) => `column(${children.join(', ')})`,
  scroll: (children) => `scroll(${children.join(', ')})`,
  row: (children) => `row(${children.join(', ')})`,
  text: (text, tone, bold) => `text[${tone}${bold ? ',bold' : ''}](${text})`,
  button: ({ label, hotkey, dimmed }) => `button[${hotkey ?? '-'}${dimmed ? ',dim' : ''}](${label})`,
};
const noop = { selectTab: (): void => undefined, refresh: (): void => undefined };

describe('renderPane', () => {
  it('lays out the empty pane: subtitle, live line, tabs, banner, refresh', () => {
    const tree = renderPane(recorder, buildPaneView(INITIAL_PANE), noop);
    expect(tree).toBe(
      'column(text[dim](no snapshot read yet), text[dim](Live: off (pane closed)), '
      + 'row(button[1](Overview), button[2,dim](Workflow), button[3,dim](Tasks), button[4,dim](Evidence), button[5,dim](Activity)), '
      + 'row(button[6,dim](Metrics), button[7,dim](Delivery)), '
      + 'text[dim](UNKNOWN: no snapshot read yet (press r)), scroll(), button[r](Refresh))',
    );
  });

  it('draws the sections of the selected tab between the banner and refresh', () => {
    const state = withTab(applyReadResult(INITIAL_PANE, { ok: true, snapshot: snapshotFixture() }, 1), 'workflow');
    const tree = renderPane(recorder, buildPaneView(state), noop);
    expect(tree.startsWith('column(text[dim](agentic-sdlc-kit · feature/authentication · 0123456789ab)')).toBe(true);
    expect(tree).toContain('text[plain,bold](Lifecycle · FEATURE-014)');
    expect(tree.endsWith('button[r](Refresh))')).toBe(true);
    // The sections scroll inside one region; the tabs above and Refresh below stay put.
    const scrollAt = tree.indexOf('scroll(column(text[plain,bold](Lifecycle · FEATURE-014)');
    expect(scrollAt).toBeGreaterThan(tree.indexOf('button[5,dim](Activity)'));
    expect(tree.indexOf('button[r](Refresh)')).toBeGreaterThan(scrollAt);
  });

  it('draws the active task in the task graph bold, so it stands out without a colour', () => {
    const state = withTab(applyReadResult(INITIAL_PANE, { ok: true, snapshot: snapshotFixture() }, 1), 'tasks');
    const tree = renderPane(recorder, buildPaneView(state), noop);
    expect(tree).toContain('text[plain,bold](▶ TASK-004  RUNNING  green  Add the retry policy)');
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
    // Seven tabs come first (overview..delivery), refresh last.
    expect(captured).toHaveLength(8);
    captured[2]?.();
    captured[6]?.();
    captured[captured.length - 1]?.();
    expect(calls).toEqual(['tab:tasks', 'tab:delivery', 'refresh']);
  });
});
