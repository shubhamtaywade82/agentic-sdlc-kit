// .github/scripts/package-consumer-check/subpath.mjs
//
// Helpers shared by the subpath entry checks: resolving a Kit subpath through the installed
// exports map, reading import specifiers, and walking the runtime import graph of an entry.

import { readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { consumerDir } from "./context.mjs";

/** Resolves a Kit subpath specifier through the installed package's exports map. */
export function resolveInstalledSubpath(specifier) {
  const parts = specifier.split("/");
  const pkgName = parts.slice(0, 2).join("/");
  const subpath = parts.length > 2 ? `./${parts.slice(2).join("/")}` : ".";
  const pkgDir = path.join(consumerDir, "node_modules", pkgName);
  const manifest = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  const target = manifest.exports?.[subpath]?.import;
  if (typeof target !== "string") throw new Error(`${pkgName} does not export ${subpath}`);
  return path.join(pkgDir, target);
}

/** Static and dynamic import specifiers of an installed JS file. */
export function jsImportSpecifiers(code) {
  const found = [];
  const re = /(?:^|[;\s])(?:import|export)\s*(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  let m;
  while ((m = re.exec(code)) !== null) found.push(m[1] ?? m[2]);
  return found;
}

/**
 * Walks the installed runtime import graph from an entry specifier. A relative import stays in the
 * graph; a bare import is followed only when it is in allowedBare; anything else is a problem, and so
 * is a file outside allowedDirs.
 */
export function walkRuntimeGraph(entrySpecifier, { allowedDirs, allowedBare }) {
  const seen = new Set();
  const queue = [resolveInstalledSubpath(entrySpecifier)];
  const problems = [];
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!allowedDirs.some((dir) => file.startsWith(dir))) problems.push(`reaches ${path.relative(consumerDir, file)}`);
    for (const spec of jsImportSpecifiers(readFileSync(file, "utf8"))) {
      if (spec.startsWith("./") || spec.startsWith("../")) queue.push(path.resolve(path.dirname(file), spec));
      else if (allowedBare.has(spec)) queue.push(resolveInstalledSubpath(spec));
      else problems.push(`${path.relative(consumerDir, file)} imports ${spec}`);
    }
  }
  const files = [...seen];
  const contents = files.map((f) => readFileSync(f));
  const raw = contents.reduce((n, b) => n + b.length, 0);
  const gzip = gzipSync(Buffer.concat(contents), { level: 9 }).length;
  return { files, problems, raw, gzip };
}

/** The payload line every subpath entry prints: file count, sizes, and the files themselves. */
export function payloadLine(label, { files, raw, gzip }) {
  return (
    `${label} payload: ${files.length} files, ${raw} B uncompressed, ${gzip} B gzip ` +
    `(${files.map((f) => path.relative(path.join(consumerDir, "node_modules"), f)).join(", ")})`
  );
}
