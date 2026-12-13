// packages/core/src/tdd/strength/parsers.ts
// Per-tool mutation-report parsers. Each returns the score, killed and generated counts, or null
// when the report does not match the tool's known format (→ `incomplete`, never a guessed score).

import { computeMutationScore, type MutationTool } from '@agentic-sdlc-kit/contracts';
import type { MutationScoreParse } from './types.js';

/**
 * Parse a mutation score from tool output. Testable offline; a tool
 * whose report format changed parses as null (→ `incomplete`), never
 * as a guessed number.
 */
export function parseMutationScore(tool: MutationTool, output: string): MutationScoreParse | null {
  const text = output.replace(/\r/g, '');
  switch (tool) {
    case 'stryker':
      return parseStryker(text);
    case 'mutmut':
      return parseMutmut(text);
    case 'mutant':
      return parseMutant(text);
    case 'go-mutesting':
    case 'gremlins':
      return parseGoMutesting(text);
    case 'cargo-mutants':
      return parseCargoMutants(text);
    case 'stryker-net':
      return parseStrykerNet(text);
  }
}

/**
 * The tool's own printed percentage when it is a finite number; otherwise the computed ratio.
 * Null when neither is available.
 */
function reportedOrComputed(
  reported: RegExpExecArray | null,
  killed: number,
  generated: number,
): number | null {
  if (reported) {
    const sc = Number.parseFloat(reported[1]!);
    if (Number.isFinite(sc)) return Math.round(sc);
  }
  return computeMutationScore(killed, generated);
}

function parseStryker(text: string): MutationScoreParse | null {
  // StrykerJS: "All mutants", "Killed: N", "Survived: N",
  // and "Mutation score: X%" (older) or
  // "Mutation score based on covered code: X%".
  const killed = /Killed:\s*(\d+)/.exec(text);
  const survived = /Survived:\s*(\d+)/i.exec(text);
  if (!killed || !survived) return null;
  const k = Number.parseInt(killed[1]!, 10);
  const generated = k + Number.parseInt(survived[1]!, 10);
  const score = reportedOrComputed(
    /Mutation score(?:\s+based on (?:covered code|all code))?:\s*([\d.]+)%/.exec(text),
    k,
    generated,
  );
  return score === null ? null : { score, killed: k, generated };
}

function parseMutmut(text: string): MutationScoreParse | null {
  // mutmut 2.x: the final table reports "<killed>/<generated>";
  // the ratio line is the source of truth.
  const m = /(\d+)\/(\d+)/.exec(text);
  if (!m) return null;
  const killed = Number.parseInt(m[1]!, 10);
  const generated = Number.parseInt(m[2]!, 10);
  if (generated <= 0 || killed > generated) return null;
  return { score: Math.round((100 * killed) / generated), killed, generated };
}

function parseMutant(text: string): MutationScoreParse | null {
  // mutant: "Killed: N" + "Mutation score : X.XX%"
  const killed = /Killed:\s*(\d+)/i.exec(text);
  const survived = /Alive:\s*(\d+)/i.exec(text);
  if (!killed || !survived) return null;
  const k = Number.parseInt(killed[1]!, 10);
  const generated = k + Number.parseInt(survived[1]!, 10);
  const score = reportedOrComputed(/Mutation score\s*:?\s*([\d.]+)%/.exec(text), k, generated);
  return score === null ? null : { score, killed: k, generated };
}

function parseGoMutesting(text: string): MutationScoreParse | null {
  // go-mutesting: "The mutation score is 0.750000 (30/40)"
  const m = /mutation score is\s*([\d.]+)\s*\((\d+)\/(\d+)\)/i.exec(text);
  if (!m) return null;
  const ratio = Number.parseFloat(m[1]!);
  const killed = Number.parseInt(m[2]!, 10);
  const generated = Number.parseInt(m[3]!, 10);
  if (generated <= 0) return null;
  return { score: Math.round(ratio * 100), killed, generated };
}

function parseCargoMutants(text: string): MutationScoreParse | null {
  // cargo-mutants: "N mutants tested: M killed" + "mutation score: X%"
  const tested = /(\d+)\s+mutants?\s+tested:\s*(\d+)\s+killed/i.exec(text);
  if (!tested) return null;
  const generated = Number.parseInt(tested[1]!, 10);
  const killed = Number.parseInt(tested[2]!, 10);
  const score = reportedOrComputed(/mutation score:\s*([\d.]+)%/i.exec(text), killed, generated);
  return score === null ? null : { score, killed, generated };
}

function parseStrykerNet(text: string): MutationScoreParse | null {
  // Stryker.NET: "Killed: N" ... "Mutation score: X%"
  const killed = /Killed:\s*(\d+)/i.exec(text);
  const survived = /Survived:\s*(\d+)/i.exec(text);
  if (!killed || !survived) return null;
  const k = Number.parseInt(killed[1]!, 10);
  const generated = k + Number.parseInt(survived[1]!, 10);
  const score = reportedOrComputed(/mutation score:\s*([\d.]+)%/i.exec(text), k, generated);
  return score === null ? null : { score, killed: k, generated };
}
