import { readdirSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join, relative } from "node:path";
import { sendError } from "./http.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

/** The build is small and fixed, so it is read once; only these paths can be served. */
export function loadStatic(root: string): (path: string, res: ServerResponse) => void {
  const files = new Map<string, { body: Buffer; type: string }>();
  for (const name of readdirSync(root, { recursive: true, encoding: "utf-8" })) {
    const full = join(root, name);
    if (!statSync(full).isFile()) continue;
    const type = TYPES[extname(full)] ?? "application/octet-stream";
    files.set(`/${relative(root, full)}`, { body: readFileSync(full), type });
  }
  if (!files.has("/index.html")) throw new Error(`no index.html in ${root}`);
  return (path, res) => {
    const file = files.get(path === "/" ? "/index.html" : path);
    if (!file) return sendError(res, 404, "not_found", "not found");
    res.writeHead(200, {
      "Content-Type": file.type,
      "Cache-Control": path.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    res.end(file.body);
  };
}
