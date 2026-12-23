import { query, request } from "./client";
import type { components } from "./schema";

export type FlowRun = components["schemas"]["FlowOut"];
export type FlowDetail = components["schemas"]["FlowDetail"];
export type FlowStep = components["schemas"]["StepOut"];
export type FlowDecision = components["schemas"]["FlowDecideIn"]["decision"];

const path = (id: string): string => `/api/v1/flow-runs/${encodeURIComponent(id)}`;

export const listWaitingFlows = (): Promise<FlowRun[]> =>
  request(`/api/v1/flow-runs${query({ status: "waiting_person", limit: 200 })}`);

export const getFlowRun = (id: string): Promise<FlowDetail> => request(path(id));

export const decideStep = (
  id: string,
  step: string,
  decision: FlowDecision,
  comment: string,
): Promise<FlowDetail> =>
  request(`${path(id)}/steps/${encodeURIComponent(step)}:decide`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ decision, comment: comment || null }),
  });
