// scripts/ecosystem-observe/types.ts
//
// Shapes of the observation source, the evidence file, and the registry records the observer reads.

export interface ObservationSource {
  headOf(slug: string): Promise<{ branch: string; sha: string }>;
  tagsOf(slug: string): Promise<string[]>;
  npmVersion(pkg: string): Promise<string | null>;
  fileAt(slug: string, sha: string, file: string): Promise<string | null>;
}

export interface RepoObservation {
  name: string;
  repository: string;
  defaultBranch: string;
  headSha: string;
  latestRelease: { tag: string; version: string } | null;
  npm: { name: string; version: string | null }[];
  facts?: Record<string, number>;
}

export interface ObservedRegistry {
  generatedBy: string;
  observedOn: string;
  repositories: RepoObservation[];
}

export interface RegistryRecordShape {
  name?: unknown;
  repository?: unknown;
  distributions?: { type?: unknown; publicPackages?: unknown }[];
}

export interface RegistryShape {
  inventoryEvidence?: { sourceCommit?: unknown };
  repositories?: RegistryRecordShape[];
}

/** Count producers keyed by registry name: the file to read at HEAD and how to count it. */
export interface FactProducer {
  file: string;
  produce: (text: string) => Record<string, number>;
}
