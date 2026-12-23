import { query, request } from "./client";
import type { components } from "./schema";

export type Approval = components["schemas"]["ApprovalView"];
export type ApprovalDetail = components["schemas"]["ApprovalDetail"];
export type Decision = components["schemas"]["DecideIn"]["decision"];

export const APPROVAL_LIMIT = 200;

const path = (id: string): string => `/api/v1/approvals/${encodeURIComponent(id)}`;

export const listPendingApprovals = (): Promise<Approval[]> =>
  request(`/api/v1/approvals${query({ status: "pending", limit: APPROVAL_LIMIT })}`);

export const getApproval = (id: string): Promise<ApprovalDetail> => request(path(id));

export const decideApproval = (id: string, decision: Decision, reason: string): Promise<Approval> =>
  request(`${path(id)}:decide`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ decision, reason: reason || null }),
  });
