/** OIDC authorization code with PKCE, done by the server. */
import type { IncomingMessage, ServerResponse } from "node:http";
import * as oidc from "openid-client";
import type { Config } from "./config.ts";
import { cookie, readCookie, redirect, sendError, sendJson } from "./http.ts";
import { LOGIN_SECONDS, SESSION_SECONDS, Store } from "./sessions.ts";
import type { PendingLogin, Session, User } from "./sessions.ts";

const REFRESH_SKEW_MS = 10_000;

/** Roles and tenant for hiding buttons only; platform-api verifies the token and decides. */
function userOf(accessToken: string, sub: string): User {
  let claims: Record<string, unknown> = {};
  try {
    claims = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString());
  } catch {
    // An opaque access token shows no roles; platform-api will refuse it anyway.
  }
  return {
    sub: typeof claims.sub === "string" ? claims.sub : sub,
    tenant: typeof claims.tenant === "string" ? claims.tenant : "",
    roles: Array.isArray(claims.roles) ? claims.roles.map(String) : [],
  };
}

export class Auth {
  private readonly sessions = new Store<Session>(SESSION_SECONDS);
  private readonly logins = new Store<PendingLogin>(LOGIN_SECONDS);
  private discovered: Promise<oidc.Configuration> | undefined;
  private readonly secure: boolean;
  private readonly sessionCookie: string;
  private readonly loginCookie: string;
  private readonly redirectUri: string;
  private readonly config: Config;

  constructor(config: Config) {
    this.config = config;
    this.secure = config.publicUrl.protocol === "https:";
    const prefix = this.secure ? "__Host-" : "";
    this.sessionCookie = `${prefix}console_session`;
    this.loginCookie = `${prefix}console_login`;
    this.redirectUri = new URL("/auth/callback", config.publicUrl).href;
  }

  private provider(): Promise<oidc.Configuration> {
    this.discovered ??= oidc
      .discovery(
        this.config.issuer,
        this.config.clientId,
        this.config.clientSecret,
        this.config.clientSecret ? undefined : oidc.None(),
        this.config.allowHttpIssuer ? { execute: [oidc.allowInsecureRequests] } : undefined,
      )
      .catch((error: unknown) => {
        this.discovered = undefined; // try again at the next login
        throw error;
      });
    return this.discovered;
  }

  async login(url: URL, res: ServerResponse): Promise<void> {
    const provider = await this.provider();
    const returnTo = url.searchParams.get("return") ?? "";
    const pending: PendingLogin = {
      verifier: oidc.randomPKCECodeVerifier(),
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      returnTo: returnTo.startsWith("#/") ? `/${returnTo}` : "/",
    };
    const target = oidc.buildAuthorizationUrl(provider, {
      redirect_uri: this.redirectUri,
      scope: this.config.scopes,
      state: pending.state,
      nonce: pending.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(pending.verifier),
      code_challenge_method: "S256",
    });
    const id = this.logins.add(pending);
    redirect(res, target.href, [cookie(this.loginCookie, id, this.secure, LOGIN_SECONDS)]);
  }

  async callback(req: IncomingMessage, url: URL, res: ServerResponse): Promise<void> {
    const loginId = readCookie(req, this.loginCookie);
    const pending = this.logins.get(loginId);
    this.logins.delete(loginId);
    if (!pending) return sendError(res, 400, "login_expired", "start the login again");
    let tokens;
    try {
      tokens = await oidc.authorizationCodeGrant(
        await this.provider(),
        new URL(url.search, this.redirectUri),
        {
          pkceCodeVerifier: pending.verifier,
          expectedState: pending.state,
          expectedNonce: pending.nonce,
          idTokenExpected: true,
        },
      );
    } catch {
      return sendError(res, 400, "login_failed", "the identity provider refused the login");
    }
    this.sessions.delete(readCookie(req, this.sessionCookie));
    const id = this.sessions.add({
      user: userOf(tokens.access_token, tokens.claims()?.sub ?? ""),
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      idToken: tokens.id_token,
      expiresAt: Date.now() + (tokens.expiresIn() ?? 60) * 1000,
      refreshing: undefined,
      streams: new Set(),
    });
    redirect(res, pending.returnTo, [
      cookie(this.sessionCookie, id, this.secure, SESSION_SECONDS),
      cookie(this.loginCookie, "", this.secure, 0),
    ]);
  }

  async logout(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const id = readCookie(req, this.sessionCookie);
    const session = this.sessions.get(id);
    this.sessions.delete(id);
    session?.streams.forEach((stream) => stream.abort());
    let url = "/";
    try {
      const provider = await this.provider();
      if (session?.idToken && provider.serverMetadata().end_session_endpoint) {
        url = oidc.buildEndSessionUrl(provider, {
          id_token_hint: session.idToken,
          post_logout_redirect_uri: this.config.publicUrl.href,
        }).href;
      }
    } catch {
      // The local session is gone either way.
    }
    res.setHeader("Set-Cookie", cookie(this.sessionCookie, "", this.secure, 0));
    sendJson(res, 200, { url });
  }

  /** The session of this request with a usable access token, or undefined. */
  async session(req: IncomingMessage): Promise<Session | undefined> {
    const id = readCookie(req, this.sessionCookie);
    const session = this.sessions.get(id);
    if (!session || session.expiresAt - Date.now() > REFRESH_SKEW_MS) return session;
    try {
      // Concurrent requests share one refresh: rotating refresh tokens work only once.
      session.refreshing ??= this.refresh(session).finally(() => {
        session.refreshing = undefined;
      });
      await session.refreshing;
    } catch (error) {
      // Only a refusal ends the session; an unreachable provider is not a reason to log out.
      if (!(error instanceof oidc.ResponseBodyError) && session.refreshToken) throw error;
      if (session.expiresAt > Date.now()) return session;
      this.sessions.delete(id);
      return undefined;
    }
    return session;
  }

  private async refresh(session: Session): Promise<void> {
    if (!session.refreshToken) throw new Error("no refresh token");
    const tokens = await oidc.refreshTokenGrant(await this.provider(), session.refreshToken);
    session.accessToken = tokens.access_token;
    session.refreshToken = tokens.refresh_token ?? session.refreshToken;
    session.idToken = tokens.id_token ?? session.idToken;
    session.expiresAt = Date.now() + (tokens.expiresIn() ?? 60) * 1000;
    session.user = userOf(tokens.access_token, session.user.sub);
  }
}
