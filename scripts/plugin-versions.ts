// scripts/plugin-versions.ts — RED stub. Signatures only, so the new regression tests in
// scripts/plugin-versions.test.ts fail on behaviour rather than on a missing module. The next
// commit replaces this with the implementation.
export interface VersionFields {
  readonly package: string | undefined;
  readonly plugin: string | undefined;
  readonly capabilities: string | undefined;
}
export function compareVersions(_a: string, _b: string): number {
  return 0;
}
export function isShippedFile(_rel: string): boolean {
  return false;
}
export function consistencyProblems(_name: string, _fields: VersionFields): string[] {
  return [];
}
export function bumpProblems(
  _name: string,
  _changed: readonly string[],
  _base: string | undefined,
  _head: string,
): string[] {
  return [];
}
export function checkPluginVersions(_root: string, _base: string | undefined): string[] {
  return [];
}
