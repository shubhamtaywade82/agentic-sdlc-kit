// packages/core/src/packs/graph.ts
//
// Dependency placement over pack ids. A node is placed once every node it depends on is placed. For an
// acyclic relation this yields a deterministic topological order; whatever is never placed is either part
// of a cycle or depends on one. The loader uses it to refuse cycles, and the resolver uses it to order
// superseding packs ahead of the packs they supersede.

export interface Placement {
  /** Ids in an order where every id follows the ids it depends on. */
  readonly order: readonly string[];
  /** Ids that could not be placed: cyclic, or depending on a cycle. */
  readonly unplaced: readonly string[];
}

export function placeInDependencyOrder(
  ids: readonly string[],
  dependsOn: (id: string) => readonly string[],
): Placement {
  const order: string[] = [];
  const placed = new Set<string>();
  let grew: boolean;
  do {
    grew = false;
    for (const id of ids) {
      if (placed.has(id) || !dependsOn(id).every((dep) => placed.has(dep))) continue;
      placed.add(id);
      order.push(id);
      grew = true;
    }
  } while (grew);
  return { order, unplaced: ids.filter((id) => !placed.has(id)) };
}
