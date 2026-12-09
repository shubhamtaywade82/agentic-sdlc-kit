import { describe, expect, it } from 'vitest';
import { placeInDependencyOrder } from './graph.js';

function graph(edges: Record<string, string[]>): (id: string) => string[] {
  return (id) => edges[id] ?? [];
}

describe('placeInDependencyOrder', () => {
  it('places each id after the ids it depends on, whatever the input order', () => {
    const deps = graph({ c: ['b'], b: ['a'], a: [] });
    expect(placeInDependencyOrder(['c', 'b', 'a'], deps).order).toEqual(['a', 'b', 'c']);
    expect(placeInDependencyOrder(['a', 'b', 'c'], deps).order).toEqual(['a', 'b', 'c']);
  });

  it('leaves a cycle, and everything downstream of it, unplaced, and places the rest', () => {
    const deps = graph({ a: ['b'], b: ['a'], c: ['a'], d: [] });
    const result = placeInDependencyOrder(['a', 'b', 'c', 'd'], deps);
    expect(result.order).toEqual(['d']);
    expect(result.unplaced).toEqual(['a', 'b', 'c']);
  });

  it('treats a self-dependency as a cycle', () => {
    const result = placeInDependencyOrder(['a'], graph({ a: ['a'] }));
    expect(result).toEqual({ order: [], unplaced: ['a'] });
  });
});
