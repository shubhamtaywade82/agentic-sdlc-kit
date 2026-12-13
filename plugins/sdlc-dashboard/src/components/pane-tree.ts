// plugins/sdlc-dashboard/src/components/pane-tree.ts
//
// Lays the PaneView out as an element tree through an abstract factory.
// The hooks module binds the factory to the engine's Box / Text / Button;
// tests bind it to a recorder, so the layout is checked without a terminal.

import type { Line, Section, Tone } from '../dashboard/model';
import type { PaneView } from '../dashboard/view-model';
import type { Tab } from '../pane/state';

export interface ElementFactory<E> {
  column(children: readonly E[]): E;
  /**
   * The one region of the pane that scrolls. A narrow terminal gives the pane
   * fewer rows than the sections need, so the header and Refresh stay put and
   * the sections scroll inside this region instead of being clipped at its edge.
   */
  scroll(children: readonly E[]): E;
  row(children: readonly E[]): E;
  text(text: string, tone: Tone, bold?: boolean): E;
  button(options: { label: string; hotkey?: string; dimmed: boolean; onPress: () => void }): E;
}

export interface PaneActions {
  selectTab(tab: Tab): void;
  refresh(): void;
}

// The renderer clips a row at the pane's edge rather than wrapping it, so a narrow
// pane would cut off the last tab's label. Five labels fit a 72-column pane.
const TABS_PER_ROW = 5;

export function renderPane<E>(f: ElementFactory<E>, view: PaneView, actions: PaneActions): E {
  const tabRows = chunk(view.tabs, TABS_PER_ROW).map((group) =>
    f.row(
      group.map((t) =>
        f.button({ label: t.label, hotkey: t.hotkey, dimmed: !t.active, onPress: () => actions.selectTab(t.id) }),
      ),
    ),
  );
  const header: E[] = [f.text(view.subtitle, 'dim'), lineElement(f, view.live), ...tabRows];
  if (view.banner !== null) header.push(lineElement(f, view.banner));
  const body = f.scroll(view.sections.map((section) => sectionElement(f, section)));
  const refresh = f.button({ label: 'Refresh', hotkey: 'r', dimmed: false, onPress: actions.refresh });
  return f.column([...header, body, refresh]);
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}

function sectionElement<E>(f: ElementFactory<E>, section: Section): E {
  return f.column([f.text(section.heading, 'plain', true), ...section.lines.map((l) => lineElement(f, l))]);
}

function lineElement<E>(f: ElementFactory<E>, l: Line): E {
  if (l.tone === 'active') return f.text(l.text, 'plain', true);
  return f.text(l.text, l.tone);
}
