/** A small OIDC provider for tests and local development: code flow with PKCE, rotating refresh. */
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import { body, json, listen } from "./http.ts";

export interface FakeUser {
  sub: string;
  tenant: string;
  roles: string[];
}

export const USERS: FakeUser[] = [
  { sub: "ayse.izleyen", tenant: "acme", roles: ["viewer"] },
  { sub: "deniz.gelistiren", tenant: "acme", roles: ["developer"] },
  { sub: "ece.guvenlik", tenant: "acme", roles: ["security"] },
  { sub: "firat.guvenlik", tenant: "acme", roles: ["security"] },
  { sub: "gul.onaylayan", tenant: "acme", roles: ["approver"] },
  { sub: "hakan.uzman", tenant: "acme", roles: ["approver", "expert", "content_reader"] },
  { sub: "svc.policy", tenant: "acme", roles: ["service"] },
];

export interface FakeOidc {
  issuer: string;
  /** Seconds an access token lives. */
  ttl: number;
  /** Every request to /token, so tests can check what was sent. */
  tokenRequests: URLSearchParams[];
  revokeRefreshTokens(): void;
  server: Server;
}

const b64 = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");
const random = (): string => randomBytes(24).toString("base64url");

export async function startOidc(port: number, host: string, ttl = 300): Promise<FakeOidc> {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "idp-1", alg: "RS256", use: "sig" };
  const codes = new Map<string, { user: FakeUser; request: URLSearchParams }>();
  const refreshTokens = new Map<string, FakeUser>();
  const fake = { ttl, tokenRequests: [] as URLSearchParams[] } as FakeOidc;

  fake.revokeRefreshTokens = () => refreshTokens.clear();

  const sign = (claims: Record<string, unknown>): string => {
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: fake.issuer, iat: now, exp: now + fake.ttl, ...claims };
    const data = `${b64({ alg: "RS256", kid: "idp-1", typ: "JWT" })}.${b64(payload)}`;
    return `${data}.${createSign("RSA-SHA256").update(data).sign(privateKey, "base64url")}`;
  };

  function tokens(user: FakeUser, clientId: string, nonce: string | null) {
    const refresh = random();
    refreshTokens.set(refresh, user);
    return {
      access_token: sign({ ...user, aud: "platform-api" }),
      id_token: sign({ sub: user.sub, aud: clientId, ...(nonce ? { nonce } : {}) }),
      refresh_token: refresh,
      token_type: "Bearer",
      expires_in: fake.ttl,
    };
  }

  fake.server = await listen(port, async (req, url, res) => {
    if (url.pathname === "/.well-known/openid-configuration") {
      return json(res, 200, {
        issuer: fake.issuer,
        authorization_endpoint: `${fake.issuer}/authorize`,
        token_endpoint: `${fake.issuer}/token`,
        jwks_uri: `${fake.issuer}/jwks`,
        end_session_endpoint: `${fake.issuer}/logout`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (url.pathname === "/jwks") return json(res, 200, { keys: [jwk] });
    if (url.pathname === "/authorize") {
      if (url.searchParams.get("code_challenge_method") !== "S256") {
        return json(res, 400, { error: "invalid_request", error_description: "PKCE required" });
      }
      const user = USERS.find((u) => u.sub === url.searchParams.get("user"));
      if (user) {
        const code = random();
        codes.set(code, { user, request: url.searchParams });
        const back = new URL(url.searchParams.get("redirect_uri") ?? "");
        back.searchParams.set("code", code);
        back.searchParams.set("state", url.searchParams.get("state") ?? "");
        res.writeHead(302, { Location: back.href });
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      const links = USERS.map(
        (u) => `<li><a href="/authorize?${url.searchParams}&user=${u.sub}">${u.sub}</a></li>`,
      );
      return res.end(`<!doctype html><title>Fake OIDC</title><ul>${links.join("")}</ul>`);
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams(await body(req));
      fake.tokenRequests.push(form);
      const clientId = form.get("client_id") ?? "";
      if (form.get("grant_type") === "refresh_token") {
        const user = refreshTokens.get(form.get("refresh_token") ?? "");
        refreshTokens.delete(form.get("refresh_token") ?? "");
        if (!user) return json(res, 400, { error: "invalid_grant" });
        return json(res, 200, tokens(user, clientId, null));
      }
      const grant = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      const challenge = createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url");
      if (
        !grant ||
        challenge !== grant.request.get("code_challenge") ||
        form.get("redirect_uri") !== grant.request.get("redirect_uri") ||
        clientId !== grant.request.get("client_id")
      ) {
        return json(res, 400, { error: "invalid_grant" });
      }
      return json(res, 200, tokens(grant.user, clientId, grant.request.get("nonce")));
    }
    if (url.pathname === "/logout") {
      res.writeHead(302, { Location: url.searchParams.get("post_logout_redirect_uri") ?? "/" });
      return res.end();
    }
    return json(res, 404, { error: "not_found" });
  });
  const address = fake.server.address();
  fake.issuer = `http://${host}:${typeof address === "object" && address ? address.port : port}`;
  return fake;
}
