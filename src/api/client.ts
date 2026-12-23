/** Calls go to this origin; the console server adds the token and forwards to platform-api. */
import type { ErrorResponse } from "../../../platform-ops/contracts/typescript";
import type { components, paths } from "./schema";

export type Run = components["schemas"]["Run"];
export type RunStatus = Run["status"];
type FreezeIn = components["schemas"]["FreezeIn"];
type RunsQuery = NonNullable<paths["/v1/runs"]["get"]["parameters"]["query"]>;
type UnfreezeQuery = NonNullable<
  paths["/v1/agents/{tenant}/{agent}:unfreeze"]["post"]["parameters"]["query"]
>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiError(response: Response): Promise<ApiError> {
  try {
    const { error } = (await response.json()) as ErrorResponse;
    return new ApiError(response.status, error.code, error.message);
  } catch {
    return new ApiError(response.status, "unreadable_error", response.statusText);
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(503, "console_unavailable", "the console server cannot be reached");
  }
  if (!response.ok) throw await apiError(response);
  return (await response.json()) as T;
}

export function query(params: Record<string, string | number | null | undefined>): string {
  const text = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])),
  ).toString();
  return text && `?${text}`;
}

const agentPath = (tenant: string, agent: string): string =>
  `/api/v1/agents/${encodeURIComponent(tenant)}/${encodeURIComponent(agent)}`;

export const listRuns = (params: RunsQuery): Promise<Run[]> =>
  request(`/api/v1/runs${query(params)}`);

export const getRun = (runId: string): Promise<Run> =>
  request(`/api/v1/runs/${encodeURIComponent(runId)}`);

export const cancelRun = (runId: string): Promise<Run> =>
  request(`/api/v1/runs/${encodeURIComponent(runId)}:cancel`, { method: "POST" });

// docket bridge: platform-api does not describe these responses, see docket.ts.
export const listAgents = (): Promise<unknown> => request("/api/v1/agents?limit=200");

export const getAgent = (tenant: string, agent: string): Promise<unknown> =>
  request(agentPath(tenant, agent));

export const freeze = (tenant: string, agent: string, body: FreezeIn): Promise<unknown> =>
  request(`${agentPath(tenant, agent)}:freeze`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

export const requestUnfreeze = (tenant: string, agent: string, reason: string): Promise<unknown> =>
  request(`${agentPath(tenant, agent)}:request-unfreeze${query({ reason })}`, { method: "POST" });

export const unfreeze = (tenant: string, agent: string, params: UnfreezeQuery): Promise<unknown> =>
  request(`${agentPath(tenant, agent)}:unfreeze${query(params)}`, { method: "POST" });
