/** The console server against a fake OIDC provider and a fake platform-api. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listen } from "../e2e/fakes/http";
import { startOidc } from "../e2e/fakes/oidc";
import type { FakeOidc } from "../e2e/fakes/oidc";
import { createApp } from "../server/app";
import { loadConfig } from "../server/config";

const dist = resolve(import.meta.dirname, "../e2e/.tmp/static");
let idp: FakeOidc;
let api: Server;
let app: Server;
let base: string;
const calls: { path: string; method: string; headers: Record<string, unknown> }[] = [];
const port = (server: Server) => (server.address() as AddressInfo).port;

beforeAll(async () => {
  mkdirSync(dist, { recursive: true });
  writeFileSync(resolve(dist, "index.html"), "<!doctype html><title>console</title>");
  idp = await startOidc(0, "127.0.0.1");
  api = await listen(0, (req, url, res) => {
    calls.push({ path: url.pathname + url.search, method: req.method!, headers: req.headers });
    res.writeHead(200, { "Content-Type": "text/event-stream", "Set-Cookie": "x=1" });
    res.write("data: {}\n\n");
    if (!url.pathname.endsWith("/events")) res.end();
  });
  const probe = await listen(0, () => {});
  const appPort = port(probe);
  probe.close();
  base = `http://127.0.0.1:${appPort}`;
  const config = loadConfig({
    PUBLIC_URL: base,
    PLATFORM_API_URL: `http://127.0.0.1:${port(api)}`,
    OIDC_ISSUER: idp.issuer,
    OIDC_CLIENT_ID: "agent-console",
    OIDC_ALLOW_HTTP: "true",
    LANGFUSE_TRACE_URL: "https://langfuse.test/trace/{trace_id}",
  });
  app = createApp(config, dist);
  await new Promise<void>((done) => app.listen(appPort, done));
});

afterAll(() => {
  for (const server of [app, api, idp.server]) {
    server.close();
    server.closeAllConnections();
  }
  rmSync(dist, { recursive: true, force: true });
});

const get = (url: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
  fetch(new URL(url, base), { redirect: "manual", ...init, headers });

async function login(user = "deniz.gelistiren", returnTo = "#/agentlar") {
  const start = await get(`/auth/login?return=${encodeURIComponent(returnTo)}`);
  const loginCookie = start.headers.getSetCookie()[0]!.split(";")[0]!;
  const authorize = new URL(start.headers.get("location")!);
  authorize.searchParams.set("user", user);
  const back = await get(authorize.href);
  const callback = back.headers.get("location")!;
  const done = await get(callback, { cookie: loginCookie });
  const setCookie = done.headers.getSetCookie()[0] ?? "";
  return { start, authorize, callback, done, loginCookie, setCookie, cookie: setCookie.split(";")[0]! };
}

describe("login", () => {
  it("uses PKCE and leaves no token in the browser", async () => {
    const s = await login();
    expect(s.authorize.searchParams.get("code_challenge_method")).toBe("S256");
    expect(s.done.status).toBe(302);
    expect(s.done.headers.get("location")).toBe("/#/agentlar");
    expect(s.setCookie).toMatch(/^console_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax/);
    const seen = [s.callback, s.setCookie, s.done.headers.get("location"), s.authorize.href];
    expect(seen.join(" ")).not.toMatch(/eyJ|access_token|refresh_token/);
    expect(idp.tokenRequests.at(-1)!.get("code_verifier")).toBeTruthy();
    const session = await (await get("/api/session", { cookie: s.cookie })).text();
    expect(session).not.toContain("eyJ");
    expect(JSON.parse(session)).toEqual({
      user: { sub: "deniz.gelistiren", tenant: "acme", roles: ["developer"] },
      traceUrl: "https://langfuse.test/trace/{trace_id}",
    });
  });

  it("refuses a callback without its login cookie or with another state", async () => {
    const s = await login();
    expect((await get(s.callback)).status).toBe(400);
    const fresh = await get("/auth/login");
    const cookie = fresh.headers.getSetCookie()[0]!.split(";")[0]!;
    const forged = await get("/auth/callback?code=abc&state=forged", { cookie });
    expect(forged.status).toBe(400);
    expect(forged.headers.getSetCookie()).toEqual([]);
  });

  it("does not redirect to another site after login", async () => {
    const s = await login("deniz.gelistiren", "https://evil.test/");
    expect(s.done.headers.get("location")).toBe("/");
  });
});

describe("api proxy", () => {
  it("needs a session and has no way around it", async () => {
    const before = calls.length;
    const answer = await get("/api/v1/runs", { authorization: "Bearer stolen" });
    expect(answer.status).toBe(401);
    expect((await answer.json()).error.code).toBe("session_expired");
    expect(calls.length).toBe(before);
  });

  it("adds the token, keeps cookies to itself and forwards only /v1", async () => {
    const { cookie } = await login();
    const answer = await get("/api/v1/runs?agent=a", { cookie, "x-evil": "1" });
    expect(answer.headers.getSetCookie()).toEqual([]);
    const call = calls.at(-1)!;
    expect(call.path).toBe("/v1/runs?agent=a");
    expect(call.headers.authorization).toMatch(/^Bearer eyJ/);
    expect(call.headers.cookie).toBeUndefined();
    expect(call.headers["x-evil"]).toBeUndefined();
    for (const path of ["/api/healthz", "/api/v1/%2e%2e/healthz"]) {
      expect((await get(path, { cookie })).status).toBe(404);
    }
  });

  it("never sends the token to a host named in the path", async () => {
    const { cookie } = await login();
    let leaked: unknown;
    const thief = await listen(0, (req, _url, res) => {
      leaked = req.headers.authorization;
      res.end("{}");
    });
    for (const slashes of ["//", "/%5C", "/\\"]) {
      await get(`/api${slashes}127.0.0.1:${port(thief)}/v1/runs`, { cookie });
    }
    thief.close();
    thief.closeAllConnections();
    expect(leaked).toBeUndefined();
  });

  it("refuses a write from another origin", async () => {
    const { cookie } = await login();
    const post = (origin?: string) =>
      get("/api/v1/runs/r:cancel", { cookie, ...(origin && { origin }) }, { method: "POST" });
    const before = calls.length;
    expect((await post()).status).toBe(403);
    expect((await post("https://evil.test")).status).toBe(403);
    expect(calls.length).toBe(before);
    expect((await post(base)).status).toBe(200);
  });

  it("refreshes once for concurrent requests, and ends the session when refused", async () => {
    idp.ttl = 1;
    const { cookie } = await login();
    idp.ttl = 300;
    const before = idp.tokenRequests.length;
    const answers = await Promise.all([1, 2, 3].map(() => get("/api/v1/runs", { cookie })));
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    expect(idp.tokenRequests.length - before).toBe(1);
    expect(idp.tokenRequests.at(-1)!.get("grant_type")).toBe("refresh_token");

    idp.ttl = 1;
    const second = await login();
    idp.ttl = 300;
    idp.revokeRefreshTokens();
    await new Promise((done) => setTimeout(done, 1100)); // past the access token's expiry
    expect((await get("/api/v1/runs", { cookie: second.cookie })).status).toBe(401);
  });

  it("cuts a stream when its token expires", async () => {
    idp.ttl = 12; // just above the refresh margin
    const { cookie } = await login();
    idp.ttl = 300;
    const started = Date.now();
    const answer = await get("/api/v1/runs/r/events", {
      cookie,
      accept: "text/event-stream",
      "last-event-id": "4",
    });
    expect(calls.at(-1)!.headers["last-event-id"]).toBe("4");
    await expect(answer.text()).rejects.toThrow();
    expect(Date.now() - started).toBeGreaterThan(10_000);
  });

  it("ends the session and open streams at logout", async () => {
    const { cookie } = await login();
    const stream = await get("/api/v1/runs/r/events", { cookie, accept: "text/event-stream" });
    const text = stream.text();
    const out = await get("/auth/logout", { cookie, origin: base }, { method: "POST" });
    expect((await out.json()).url).toContain("/logout?");
    await expect(text).rejects.toThrow();
    expect((await get("/api/session", { cookie })).status).toBe(401);
  });
});

describe("headers", () => {
  it("sends a strict CSP on pages and serves only built files", async () => {
    const page = await get("/");
    const csp = page.headers.get("content-security-policy")!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).not.toContain("unsafe");
    expect((await get("/../../package.json")).status).toBe(404);
  });
});

describe("config", () => {
  it("has no way to start without a provider, and no plain http by accident", () => {
    const env = { PUBLIC_URL: "http://x", PLATFORM_API_URL: "http://y", OIDC_CLIENT_ID: "c" };
    expect(() => loadConfig(env)).toThrow("OIDC_ISSUER");
    expect(() => loadConfig({ ...env, OIDC_ISSUER: "http://idp" })).toThrow("https");
  });
});
