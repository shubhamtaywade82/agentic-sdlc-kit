// packages/contracts/src/agent-tools/code-intelligence.ts
//
// Input contracts for the code-intelligence tools (kit_code_*) and the external gateway
// (kit_external_*). Every schema is strict: an unrecognized key is an error. Identifiers are
// bounded, so a host cannot send an unbounded query or path list.

import { z } from 'zod';

const Query = z.string().trim().min(1).max(200);
const SymbolId = z.string().min(1).max(300);
const FilePath = z.string().min(1).max(500);
const Line = z.number().int().positive().max(1_000_000);

export const KitCodeHealthInputSchema = z.object({}).strict();
export type KitCodeHealthInput = z.infer<typeof KitCodeHealthInputSchema>;

export const KitCodeSearchInputSchema = z
  .object({ query: Query, limit: z.number().int().positive().max(50).optional() })
  .strict();
export type KitCodeSearchInput = z.infer<typeof KitCodeSearchInputSchema>;

export const KitCodeGraphInputSchema = z
  .object({
    query: Query,
    mode: z.string().min(1).max(40).optional(),
    focus: SymbolId.optional(),
    maxDepth: z.number().int().positive().max(10).optional(),
  })
  .strict();
export type KitCodeGraphInput = z.infer<typeof KitCodeGraphInputSchema>;

export const KitCodeSymbolInputSchema = z.object({ query: Query, symbolId: SymbolId }).strict();
export type KitCodeSymbolInput = z.infer<typeof KitCodeSymbolInputSchema>;

export const KitCodeSourceInputSchema = z
  .object({ file: FilePath, startLine: Line.optional(), endLine: Line.optional() })
  .strict()
  .refine((v) => v.startLine === undefined || v.endLine === undefined || v.endLine >= v.startLine, {
    message: 'endLine must be at least startLine',
  });
export type KitCodeSourceInput = z.infer<typeof KitCodeSourceInputSchema>;

export const KitCodePathInputSchema = z
  .object({ query: Query, sourceId: SymbolId, targetId: SymbolId })
  .strict();
export type KitCodePathInput = z.infer<typeof KitCodePathInputSchema>;

export const KitCodeImpactInputSchema = z.object({ query: Query, symbolId: SymbolId }).strict();
export type KitCodeImpactInput = z.infer<typeof KitCodeImpactInputSchema>;

export const KitCodeChangedImpactInputSchema = z
  .object({
    query: Query,
    files: z.array(FilePath).min(1).max(200),
    /** Answer from the source alone: quick, with only the lists that the source can give. */
    sourceOnly: z.boolean().optional(),
  })
  .strict();
export type KitCodeChangedImpactInput = z.infer<typeof KitCodeChangedImpactInputSchema>;

export const KitCodeExplainInputSchema = z.object({ query: Query, edgeId: SymbolId }).strict();
export type KitCodeExplainInput = z.infer<typeof KitCodeExplainInputSchema>;

export const KitCodeContextInputSchema = z
  .object({ query: Query, focusLimit: z.number().int().min(1).max(5).optional() })
  .strict();
export type KitCodeContextInput = z.infer<typeof KitCodeContextInputSchema>;

export const KitExternalListInputSchema = z.object({}).strict();
export type KitExternalListInput = z.infer<typeof KitExternalListInputSchema>;

export const KitExternalCallInputSchema = z
  .object({
    serverId: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'lowercase letters, digits and hyphens'),
    tool: z.string().min(1).max(128),
    args: z.record(z.string(), z.unknown()).default({}),
    workflowId: z.string().min(1).max(128).optional(),
  })
  .strict();
export type KitExternalCallInput = z.infer<typeof KitExternalCallInputSchema>;

/** Names of the code-intelligence and gateway tools. The dispatcher owns them as one group. */
export const CODE_INTELLIGENCE_TOOL_NAMES = [
  'kit_code_health',
  'kit_code_search',
  'kit_code_graph',
  'kit_code_symbol',
  'kit_code_source',
  'kit_code_path',
  'kit_code_impact',
  'kit_code_changed_impact',
  'kit_code_explain',
  'kit_code_context',
  'kit_external_list',
  'kit_external_call',
] as const;
