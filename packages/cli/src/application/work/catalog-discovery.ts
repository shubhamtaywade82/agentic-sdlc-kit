// packages/cli/src/application/work/catalog-discovery.ts
//
// Application-layer wrapper for discoverCatalog. Discovers components,
// ownership, relationships, and capabilities across a repository.

import { discoverCatalog } from '@agentic-sdlc-kit/core';
import type { RepositoryCatalog } from '@agentic-sdlc-kit/contracts';

export async function discoverRepositoryCatalog(
  rootPath: string,
  maxDepth?: number,
): Promise<RepositoryCatalog> {
  return discoverCatalog({ rootPath, maxDepth });
}

export function formatCatalog(catalog: RepositoryCatalog): string {
  const lines: string[] = [];
  lines.push('=== Repository Catalog ===');
  lines.push('');
  lines.push(`Root: ${catalog.rootPath}`);
  lines.push(`Generated: ${catalog.generatedAt}`);
  lines.push(`Components: ${catalog.components.length}`);
  lines.push(`Relationships: ${catalog.relationships.length}`);
  lines.push('');

  if (catalog.components.length > 0) {
    lines.push('Components:');
    for (const comp of catalog.components) {
      const stacks = comp.stacks.length > 0 ? ` (${comp.stacks.join(', ')})` : '';
      const version = comp.version ? ` v${comp.version}` : '';
      lines.push(`  ${comp.id}${version}${stacks} [${comp.kind}]`);
      if (comp.entryPoints.length > 0) {
        lines.push(`    entry: ${comp.entryPoints.join(', ')}`);
      }
    }
    lines.push('');
  }

  if (catalog.relationships.length > 0) {
    lines.push('Relationships:');
    for (const rel of catalog.relationships) {
      lines.push(`  ${rel.from} --[${rel.type}]--> ${rel.to}`);
    }
    lines.push('');
  }

  if (catalog.limitations.length > 0) {
    lines.push('Limitations:');
    for (const lim of catalog.limitations) {
      lines.push(`  - ${lim}`);
    }
  }

  return lines.join('\n');
}
