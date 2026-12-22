/** Settings from the environment. A missing required value stops the server: no "auth off". */
export interface Config {
  port: number;
  publicUrl: URL;
  apiUrl: URL;
  issuer: URL;
  clientId: string;
  clientSecret: string | undefined;
  scopes: string;
  allowHttpIssuer: boolean;
  traceUrlTemplate: string | null;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`${name} is required`);
    return value;
  };
  const allowHttpIssuer = env.OIDC_ALLOW_HTTP === "true";
  const issuer = new URL(required("OIDC_ISSUER"));
  if (issuer.protocol !== "https:" && !allowHttpIssuer) {
    throw new Error("OIDC_ISSUER must be https (OIDC_ALLOW_HTTP=true for local development)");
  }
  const traceUrlTemplate = env.LANGFUSE_TRACE_URL || null;
  if (traceUrlTemplate && !/^https?:\/\/.*\{trace_id\}/.test(traceUrlTemplate)) {
    throw new Error("LANGFUSE_TRACE_URL must be an http(s) URL containing {trace_id}");
  }
  return {
    port: Number(env.PORT ?? 8480),
    publicUrl: new URL(required("PUBLIC_URL")),
    apiUrl: new URL(required("PLATFORM_API_URL")),
    issuer,
    clientId: required("OIDC_CLIENT_ID"),
    clientSecret: env.OIDC_CLIENT_SECRET || undefined,
    scopes: env.OIDC_SCOPES || "openid profile offline_access",
    allowHttpIssuer,
    traceUrlTemplate,
  };
}
