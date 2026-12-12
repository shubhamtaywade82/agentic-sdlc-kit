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
  row(children: readonly E[]): E;
  text(text: string, tone: Tone, bold?: boolean): E;
  button(options: { label: string; hotkey?: string; dimmed: boolean; onPress: () => void }): E;
}

export interface PaneActions {
  selectTab(tab: Tab): void;
  refresh(): void;
}

export function renderPane<E>(f: ElementFactory<E>, view: PaneView, actions: PaneActions): E {
  const tabs = f.row(
    view.tabs.map((t) =>
      f.button({ label: t.label, hotkey: t.hotkey, dimmed: !t.active, onPress: () => actions.selectTab(t.id) }),
    ),
  );
  const parts: E[] = [f.text(view.subtitle, 'dim'), tabs];
  if (view.banner !== null) parts.push(lineElement(f, view.banner));
  for (const section of view.sections) parts.push(sectionElement(f, section));
  parts.push(f.button({ label: 'Refresh', hotkey: 'r', dimmed: false, onPress: actions.refresh }));
  return f.column(parts);
}

function sectionElement<E>(f: ElementFactory<E>, section: Section): E {
  return f.column([f.text(section.heading, 'plain', true), ...section.lines.map((l) => lineElement(f, l))]);
}

function lineElement<E>(f: ElementFactory<E>, l: Line): E {
  return f.text(l.text, l.tone);
}
