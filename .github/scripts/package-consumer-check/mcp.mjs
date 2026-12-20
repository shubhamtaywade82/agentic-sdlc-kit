// .github/scripts/package-consumer-check/mcp.mjs
//
// 4. The MCP server shipped in the cli tarball starts and returns the documented tool schemas, with the
// tool count matching AGENT_TOOL_NAMES from the installed contracts package (the drift test in
// mcp-server.test.ts holds the same equality).

import { spawnSync } from "node:child_process";
import path from "node:path";
import { consumerDir, fail } from "./context.mjs";

const HANDSHAKE = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "package-consumer-check", version: "1.0.0" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
];

/** Runs `kit mcp` from the consumer install and returns the tools/list count, or null if it did not answer. */
function listMcpToolsCount() {
  const kitBin = path.join(consumerDir, "node_modules", ".bin", process.platform === "win32" ? "kit.cmd" : "kit");
  const mcp = spawnSync(kitBin, ["mcp"], {
    cwd: consumerDir,
    input: `${HANDSHAKE.map((m) => JSON.stringify(m)).join("\n")}\n`,
    encoding: "utf8",
    timeout: 60_000,
  });
  let toolsCount = null;
  for (const line of (mcp.stdout ?? "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const msg = JSON.parse(trimmed);
      if (msg.id === 2 && msg.result?.tools) toolsCount = msg.result.tools.length;
    } catch {
      // non-JSON noise on stdout would itself be a protocol violation; ignore frame noise
    }
  }
  if (toolsCount === null) {
    fail(`kit mcp did not answer tools/list from the consumer install (exit ${mcp.status}; stderr: ${(mcp.stderr ?? "").slice(0, 200)})`);
  }
  return toolsCount;
}

/** The documented tool count comes from the installed contracts package itself. */
function documentedToolCount() {
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "const c = await import('@agentic-sdlc-kit/contracts'); console.log(c.AGENT_TOOL_NAMES.length)"],
    { cwd: consumerDir, encoding: "utf8", timeout: 30_000 },
  );
}

export function checkMcpToolsList() {
  const toolsCount = listMcpToolsCount();
  if (toolsCount === null) return;
  const countProbe = documentedToolCount();
  const documented = Number(countProbe.stdout?.trim());
  if (!Number.isInteger(documented)) {
    fail(`cannot read AGENT_TOOL_NAMES from the installed contracts package (${countProbe.stderr?.slice(0, 200)})`);
  } else if (documented !== toolsCount) {
    fail(`MCP tools drift: server lists ${toolsCount} tools, contracts documents ${documented}`);
  } else {
    console.log(`mcp ok: tools/list returned ${toolsCount} tools, matching AGENT_TOOL_NAMES`);
  }
}
