// scripts/sdk-boundary.ts
//
// The MCP SDK import boundary (ADR-0029). Only the external-mcp application layer and the kit's
// own MCP server may import @modelcontextprotocol/*. Core, contracts and the rest of the CLI reach
// external tools through the broker, never through the SDK.
//
// A static scanner sees only what the source spells out, so the rule also refuses the forms that
// would hide an import from it. Outside the boundary, a dynamic import() or require() is read as a
// literal specifier only when the whole first argument is one quoted string, ended by the call or
// followed by the options argument. Any other argument — a variable, a template literal, or a
// quoted string with a trailing expression, such as a specifier split across two strings — is a
// violation, even when it does not name the SDK, because the scanner cannot tell what it loads. So
// is importing the module builtin, whose loader can load anything. A bare side-effect import
// (`import '...'`) is read like any other literal form. Inside the boundary these forms are
// allowed, since the SDK may be imported there.
//
// Comments are stripped before the scan, so prose in a comment may spell out any import form: a
// comment loads nothing. String contents stay code — the scanner reads the quoted specifier of a
// real import from a literal, and prose inside a string is still flagged rather than excused. The
// stripper tracks quotes, template interpolation and regex literals, so neither prose in a comment
// nor the interior of a regex can blank a real import from the scan: a misread leaves text in the
// scan, never out of it.
//
// Pure functions over repo-relative paths and source text, so the rule is tested with fixtures
// (scripts/sdk-boundary.test.ts) and the tree is checked by check-architecture.ts.

export type { BoundaryFinding } from './sdk-boundary/findings.js';
export { isSdkScannedFile } from './sdk-boundary/policy.js';
export { sdkImportViolations } from './sdk-boundary/findings.js';
export { stripComments } from './sdk-boundary/comments.js';
