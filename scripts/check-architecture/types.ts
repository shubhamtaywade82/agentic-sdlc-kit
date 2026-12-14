// scripts/check-architecture/types.ts
// Shapes shared by the architecture gate's modules.

/** One scanned package: its name, its source root, and the siblings it may import. */
export interface Pkg {
  name: string;
  dir: string;
  allowedImports: ReadonlyArray<string>;
}

export interface Violation {
  pkg: string;
  file: string;
  importStatement: string;
  reason: string;
}
