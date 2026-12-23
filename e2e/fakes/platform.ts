/**
 * docket and runtime-controller as platform-api sees them. docket's shapes and rules follow
 * agent-registry (routes_freeze.py, service/freeze.py, service/inspect.py).
 */
import { body, json, listen } from "./http.ts";

interface Agent {
  name: string;
  purpose: string;
  owner_team: string;
  freeze: { frozen: boolean; reason: string | null; since: string | null; by: string | null };
  request: { id: number; requested_by: string; expires_at: string } | null;
}

export const HOSTILE = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';

const agent = (name: string, purpose: string, team = "platform-team"): Agent => ({
  name,
  purpose,
  owner_team: team,
  freeze: { frozen: false, reason: null, since: null, by: null },
  request: null,
});

export async function startDocket(port: number) {
  const agents = new Map(
    [
      agent("support-triage", "Destek taleplerini sınıflandırır"),
      agent("kb-search", "Bilgi tabanında arar"),
      agent("hostile-agent", HOSTILE, "destek-ekibi"),
    ].map((a) => [a.name, a]),
  );
  let requests = 0;

  return listen(port, async (req, url, res) => {
    const token = (req.headers.authorization ?? "").split(".")[1] ?? "";
    const claims = JSON.parse(Buffer.from(token, "base64url").toString() || "{}");
    const roles: string[] = claims.roles ?? [];
    const refuse = (status: number, error: string, message = error) =>
      json(res, status, { error, message });
    if (url.pathname === "/v1/agents") {
      const rows = [...agents.values()].map((a, id) => ({
        id,
        name: a.name,
        tenant: "acme",
        owner_team: a.owner_team,
        purpose: a.purpose,
        retired_at: null,
        active_version: "1.2.0",
        active_since: "2026-12-01T09:00:00+00:00",
      }));
      return json(res, 200, { agents: rows, total: rows.length });
    }
    const match = /^\/v1\/agents\/([^/]+)\/([^/:]+)(?:\/(resolve|versions)|:([a-z-]+))?$/.exec(url.pathname);
    const found = match && agents.get(match[2]!);
    if (!match || !found) return refuse(404, "agent_not_found", "not registered");
    const [, tenant, name, resolve, action] = match;
    if (resolve === "versions") {
      const versions = [
        { semver: "1.2.0", success_rate: 0.92 },
        { semver: "1.1.0", success_rate: 0.8 },
      ];
      return json(res, 200, { versions });
    }
    if (resolve) {
      if (found.freeze.frozen) return refuse(423, "agent_frozen", `${name} is frozen`);
      const manifest = {
        package_digest: `sha256:${"a".repeat(64)}`,
        model_policy: { budget_usd_per_task: 0.5 },
      };
      return json(res, 200, { agent: name, tenant, version: "1.2.0", manifest });
    }
    if (!action) {
      return json(res, 200, {
        agent: {
          name,
          tenant,
          owner_team: found.owner_team,
          purpose: found.purpose,
          retired_at: null,
          created_at: "2026-11-01T09:00:00+00:00",
        },
        active: {
          semver: "1.2.0",
          tools: [],
          data_scopes: [],
          criticality: "standard",
          success_rate: 0.92,
        },
        counts: { versions: 1, active_versions: 1, deployments: 1, retired_versions: 0 },
        freeze: { ...found.freeze, scope: found.freeze.frozen ? "agent" : null },
      });
    }
    const actor: string = claims.sub;
    const now = new Date().toISOString();
    const allowed = action === "unfreeze" ? ["security"] : ["security", "publisher"];
    if (!allowed.some((role) => roles.includes(role))) return refuse(403, "forbidden");
    if (action === "freeze") {
      const { reason } = JSON.parse(await body(req));
      if (found.freeze.frozen) return refuse(409, "already_frozen");
      found.freeze = { frozen: true, reason, since: now, by: actor };
      return json(res, 200, { frozen: true, tenant, name, reason, frozen_at: now });
    }
    if (!found.freeze.frozen) return refuse(409, "not_frozen");
    if (action === "request-unfreeze") {
      const reused = found.request !== null;
      found.request ??= {
        id: ++requests,
        requested_by: actor,
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      };
      const { id, ...rest } = found.request;
      return json(res, 200, { status: "pending", request_id: id, tenant, name, ...rest, reused });
    }
    const requestId = Number(url.searchParams.get("request_id"));
    if (!requestId) return refuse(409, "second_approver_required");
    if (found.request?.id !== requestId) return refuse(404, "unfreeze_request_not_found");
    if (found.request.requested_by === actor) {
      return refuse(409, "self_approval", "the requester cannot approve their own request");
    }
    found.freeze = { frozen: false, reason: null, since: now, by: actor };
    found.request = null;
    return json(res, 200, { frozen: false, tenant, name, approved_by: actor });
  });
}

/** Keeps each BoxRequest, so a test can act as the box with its run_token. */
export async function startRuntime(port: number) {
  const boxes = new Map<string, Record<string, unknown>>();
  return listen(port, async (req, url, res) => {
    if (req.method === "POST" && url.pathname === "/v1/boxes") {
      const request = JSON.parse(await body(req));
      const existed = boxes.has(request.run_id);
      boxes.set(request.run_id, request);
      return json(res, existed ? 200 : 201, { run_id: request.run_id, phase: "running" });
    }
    const [, test, id] = /^(\/_test)?\/v1\/boxes\/([^/]+)$/.exec(url.pathname) ?? [];
    const box = boxes.get(id ?? "");
    if (req.method === "DELETE") {
      res.writeHead(204);
      return res.end();
    }
    if (!box) return json(res, 404, { error: "not_found" });
    return json(res, 200, test ? box : { run_id: id, phase: "running" });
  });
}
