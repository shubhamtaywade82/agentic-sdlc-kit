// packages/core/src/project-profile/serializer/sections/approvals.ts
//
// `approvals:` block (ADR-0060): two lists of operation patterns, each a flow list or a block list.
//   approvals:
//     allowAlways: ['lesson:*']
//     allowAgentRelayed:
//       - elicit
// Reading the section grants nothing. A repository file cannot approve for the user, so the approval
// bridge ignores both lists; they are parsed so that a profile that declares them still loads.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { unquote } from '../../yaml-scalars.js';
import {
  parseFlowArray,
  ProfileParseError,
  scanBlock,
  type BlockLine,
  type SectionLine,
} from '../shared.js';

type Approvals = NonNullable<ProjectProfile['approvals']>;

const LIST_KEY = /^(allowAlways|allowAgentRelayed):\s*(.*)$/;
const LIST_ITEM = /^-\s+(.+)$/;

export function parseApprovalsSection(lines: readonly SectionLine[]): {
  approvals: Approvals;
  next: number;
} {
  const { items, next } = scanBlock(lines);
  const approvals: Approvals = { allowAlways: [], allowAgentRelayed: [] };
  // The list that block items belong to; null after a flow list, which is already complete.
  let open: string[] | null = null;
  for (const item of items) {
    const entry = LIST_ITEM.exec(item.line);
    if (entry && open && item.indent > 2) {
      open.push(unquote(entry[1]!));
      continue;
    }
    open = readList(approvals, item);
  }
  return { approvals, next };
}

function readList(approvals: Approvals, { line, lineNo, indent }: BlockLine): string[] | null {
  const kv = LIST_KEY.exec(line);
  if (!kv || indent !== 2) {
    throw new ProfileParseError(
      `line ${lineNo}: unsupported key under approvals: (expected allowAlways or allowAgentRelayed, got "${line}")`,
    );
  }
  const list = approvals[kv[1] as keyof Approvals];
  const rest = kv[2]!.trim();
  if (rest === '') return list;
  const flow = parseFlowArray(rest);
  if (!flow) throw new ProfileParseError(`line ${lineNo}: ${kv[1]} must be a list, got "${rest}"`);
  list.push(...flow.map(unquote));
  return null;
}
