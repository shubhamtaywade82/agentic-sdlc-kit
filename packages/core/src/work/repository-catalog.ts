// packages/core/src/work/repository-catalog.ts
//
// Universal work orchestration — repository catalog.
//
// Auto-discovers components, ownership, relationships, and capabilities
// across one or more repositories.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  CatalogComponent,
  CatalogRelationship,
  RepositoryCatalog,
} from '@agentic-sdlc-kit/contracts';

export interface CatalogDiscoveryInput {
  readonly rootPath: string;
  readonly maxDepth?: number;
}

async function exists(filePath: string): Promise<boolean> {
  try { await fs.access(filePath); return true; } catch { return false; }
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Discover a single repository's component info.
 */
async function discoverComponent(repoPath: string): Promise<CatalogComponent | null> {
  const name = path.basename(repoPath);
  const pkg = await readJsonSafe<{ name?: string; version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; scripts?: Record<string, string>; main?: string }>(path.join(repoPath, 'package.json'));

  const stacks: string[] = [];
  if (pkg) {
    if (pkg.dependencies?.['react'] || pkg.devDependencies?.['react']) stacks.push('react');
    if (pkg.dependencies?.['typescript'] || pkg.devDependencies?.['typescript']) stacks.push('typescript');
    if (pkg.dependencies?.['rb'] || pkg.devDependencies?.['rb']) stacks.push('rb');
    if (pkg.dependencies?.['express'] || pkg.devDependencies?.['express']) stacks.push('node-express');
  }

  // Detect Gemfile-based projects
  if (await exists(path.join(repoPath, 'Gemfile'))) {
    stacks.push('rb');
  }

  // Detect requirements-based projects
  if (await exists(path.join(repoPath, 'requirements.txt')) || await exists(path.join(repoPath, 'pyproject.toml'))) {
    stacks.push('py');
  }

  // Detect Go
  if (await exists(path.join(repoPath, 'go.mod'))) {
    stacks.push('go');
  }

  // Detect Cargo-based projects
  if (await exists(path.join(repoPath, 'Cargo.toml'))) {
    stacks.push('rs');
  }

  const entryPoints: string[] = [];
  if (pkg?.main) entryPoints.push(pkg.main);
  if (await exists(path.join(repoPath, 'src', 'index.ts'))) entryPoints.push('src/index.ts');
  if (await exists(path.join(repoPath, 'src', 'index.js'))) entryPoints.push('src/index.js');

  const kind = pkg?.scripts?.start ? 'application' : pkg?.main ? 'library' : 'package';

  return {
    id: name,
    name: pkg?.name ?? name,
    repository: name,
    stacks: [...new Set(stacks)],
    packageManager: pkg ? 'npm' : await exists(path.join(repoPath, 'Gemfile')) ? 'bundler' : await exists(path.join(repoPath, 'Cargo.toml')) ? 'cargo' : undefined,
    entryPoints,
    kind,
    version: pkg?.version,
  };
}

/**
 * Discover relationships between components based on package.json dependencies.
 */
async function discoverRelationships(
  components: CatalogComponent[],
  rootPath: string,
): Promise<CatalogRelationship[]> {
  const relationships: CatalogRelationship[] = [];

  for (const comp of components) {
    const pkgPath = path.join(rootPath, comp.id, 'package.json');
    const pkg = await readJsonSafe<{ dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>(pkgPath);
    if (!pkg) continue;

    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const dep of Object.keys(allDeps)) {
      // Check if dep matches another component
      const depComp = components.find((c) => c.name === dep || c.id === dep);
      if (depComp) {
        relationships.push({
          from: comp.id,
          to: depComp.id,
          type: 'depends-on',
          scope: 'internal',
          evidence: `package.json dependency: ${dep}`,
        });
      }
    }
  }

  return relationships;
}

/**
 * Discover all components in a directory (up to maxDepth).
 */
async function discoverComponents(
  rootPath: string,
  maxDepth: number,
  depth: number = 0,
): Promise<CatalogComponent[]> {
  const components: CatalogComponent[] = [];
  if (depth > maxDepth) return components;

  // Check if this directory is a component (has package.json, Gemfile, etc.)
  const isComponent = await exists(path.join(rootPath, 'package.json')) ||
    await exists(path.join(rootPath, 'Gemfile')) ||
    await exists(path.join(rootPath, 'go.mod')) ||
    await exists(path.join(rootPath, 'Cargo.toml')) ||
    await exists(path.join(rootPath, 'pyproject.toml'));

  if (isComponent) {
    const comp = await discoverComponent(rootPath);
    if (comp) components.push(comp);
  }

  // Also scan subdirectories for nested components
  let entries: string[];
  try {
    entries = await fs.readdir(rootPath);
  } catch {
    return components;
  }

  for (const entry of entries) {
    if (entry.startsWith('.') || entry === 'node_modules' || entry === 'dist') continue;
    const fullPath = path.join(rootPath, entry);
    let stat;
    try {
      stat = await fs.stat(fullPath);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      const subComponents = await discoverComponents(fullPath, maxDepth, depth + 1);
      components.push(...subComponents);
    }
  }

  return components;

}

/**
 * Discover a repository catalog.
 */
export async function discoverCatalog(
  input: CatalogDiscoveryInput,
): Promise<RepositoryCatalog> {
  const maxDepth = input.maxDepth ?? 3;
  const components = await discoverComponents(input.rootPath, maxDepth);
  const relationships = await discoverRelationships(components, input.rootPath);

  const limitations: string[] = [];
  if (components.length === 0) {
    limitations.push('No components discovered in the scanned directory');
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    rootPath: input.rootPath,
    components,
    relationships,
    limitations,
  };
}
