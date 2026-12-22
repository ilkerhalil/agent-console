/**
 * openapi.json describes no body for the docket bridge endpoints, so these shapes cannot be
 * generated. They are checked at run time: a changed field shows an error instead of blanks.
 */
import { ApiError } from "./client";

export interface AgentRow {
  name: string;
  purpose: string;
  owner_team: string;
  active_version: string | null;
}

export interface AgentDetail {
  agent: { name: string; purpose: string; owner_team: string };
  active: { semver: string | null };
  freeze: {
    frozen: boolean;
    scope: "agent" | "tenant" | null;
    reason: string | null;
    since: string | null;
    by: string | null;
  };
}

export interface UnfreezeRequest {
  request_id: number;
  requested_by: string;
  expires_at: string;
  reused?: boolean;
}

type Check = (value: unknown) => boolean;
const text: Check = (v) => typeof v === "string";
const orNull =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const object =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === "object" &&
    v !== null &&
    Object.entries(fields).every(([key, check]) => check((v as Record<string, unknown>)[key]));

function parse<T>(value: unknown, check: Check): T {
  if (check(value)) return value as T;
  throw new ApiError(502, "unexpected_response", "docket answered in an unknown shape");
}

const agentRow = object({
  name: text,
  purpose: text,
  owner_team: text,
  active_version: orNull(text),
});

export const parseAgents = (value: unknown): AgentRow[] =>
  parse<{ agents: AgentRow[] }>(
    value,
    object({ agents: (v) => Array.isArray(v) && v.every(agentRow) }),
  ).agents;

export const parseAgent = (value: unknown): AgentDetail =>
  parse(
    value,
    object({
      agent: object({ name: text, purpose: text, owner_team: text }),
      active: object({ semver: orNull(text) }),
      freeze: object({
        frozen: (v) => typeof v === "boolean",
        scope: orNull(text),
        reason: orNull(text),
        since: orNull(text),
        by: orNull(text),
      }),
    }),
  );

export const parseUnfreezeRequest = (value: unknown): UnfreezeRequest =>
  parse(
    value,
    object({
      request_id: (v) => typeof v === "number",
      requested_by: text,
      expires_at: text,
    }),
  );
