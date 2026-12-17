// scripts/validate-ecosystem-registry/types.ts
// Registry shapes and the validator's result contract.

export interface EcosystemRegistry {
  schemaVersion: number;
  updated: string;
  inventoryEvidence: {
    scanDate: string;
    coverage: string;
    evidenceSource: string;
    publicRepositoriesSeen?: number;
    privateRepositoriesSeen?: number;
    confidence: string;
    sourceCommit?: string;
    maxStalenessDays?: number;
  };
  repositories: RepositoryRecord[];
}

export interface RepositoryRecord {
  name: string;
  role: string;
  ownership: string;
  repository: string;
  summary?: string;
  distributions: DistributionRecord[];
  consumers: string[];
  dependencies: DependencyRecord[];
  releaseAuthority: string;
  releaseAuthorityStatus?: string;
  adoptionStatus: string;
  audit: boolean;
  visibility: string;
  archived: boolean;
  integrationStatus: string;
  evidence: string[];
  confidence: string;
  notes?: string;
  sourceCommit?: string;
}

export interface DistributionRecord {
  type: string;
  name?: string;
  path?: string;
  workspace?: string;
  publicPackages?: string[];
}

export interface DependencyRecord {
  name: string;
  integrationStatus: string;
  requirement?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/** Records one rule violation. Violations are reported in evaluation order. */
export type Fail = (msg: string) => void;
