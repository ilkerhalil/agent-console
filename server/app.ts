import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { Auth } from "./auth.ts";
import type { Config } from "./config.ts";
import { SECURITY_HEADERS, sendError, sendJson } from "./http.ts";
import { proxy } from "./proxy.ts";
import { loadStatic } from "./static.ts";

export function createApp(config: Config, staticRoot: string): Server {
  const auth = new Auth(config);
  const serveStatic = loadStatic(staticRoot);

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", config.publicUrl);
    const path = url.pathname;
    const reading = req.method === "GET" || req.method === "HEAD";
    // Cookies are sent by the browser on its own: writes must come from our own pages.
    if (!reading && req.headers.origin !== config.publicUrl.origin) {
      return sendError(res, 403, "bad_origin", "request from another origin");
    }
    if (path === "/healthz") return sendJson(res, 200, { status: "ok" });
    if (path === "/auth/login" && reading) return auth.login(url, res);
    if (path === "/auth/callback" && reading) return auth.callback(req, url, res);
    if (path === "/auth/logout" && req.method === "POST") return auth.logout(req, res);
    if (path.startsWith("/api/")) {
      const session = await auth.session(req);
      if (!session) return sendError(res, 401, "session_expired", "log in again");
      if (path === "/api/session") {
        return sendJson(res, 200, { user: session.user, traceUrl: config.traceUrlTemplate });
      }
      return proxy(config.apiUrl, session, req, url, res);
    }
    if (reading) return serveStatic(path, res);
    return sendError(res, 404, "not_found", "not found");
  }

  return createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    handle(req, res).catch((error: unknown) => {
      console.error("request failed:", error instanceof Error ? error.message : "unknown error");
      if (res.headersSent) res.destroy();
      else sendError(res, 503, "identity_provider_unavailable", "the login service cannot answer");
    });
  });
}
