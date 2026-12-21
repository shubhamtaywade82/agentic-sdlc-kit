// .github/scripts/package-consumer-check/context.mjs
//
// The consumer directory, the public package list, and the shared error sink for the checks.

import path from "node:path";

export const PUBLIC_PACKAGES = [
  "@agentic-sdlc-kit/contracts",
  "@agentic-sdlc-kit/core",
  "@agentic-sdlc-kit/cli",
  "@agentic-sdlc-kit/testing",
  "@agentic-sdlc-kit/mod-sdk",
  "@agentic-sdlc-kit/claude-code-adapter",
  "@agentic-sdlc-kit/cockpit",
];

// Library packages whose entry point is importable in-process. `cli` is excluded:
// its entry point is the bin runner (printing usage and exiting when imported);
// the CLI is exercised by executing the binary instead — the MCP handshake below
// spawns it, and the workflow runs kit --version / doctor / inspect.
export const IMPORTABLE_PACKAGES = PUBLIC_PACKAGES.filter((n) => n !== "@agentic-sdlc-kit/cli");

export const consumerDir = path.resolve(process.argv[2] ?? "");
export const errors = [];

export const fail = (msg) => {
  errors.push(msg);
  console.error(`::error::${msg}`);
};
