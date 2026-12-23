/** Everything the review screen reads and writes. */
import { query, request } from "./client";
import type { components, paths } from "./schema";

export type RunContent = components["schemas"]["Content"];
export type Feedback = components["schemas"]["FeedbackOut"];
export type NewFeedback = components["schemas"]["FeedbackIn"];
export type ErrorType = NonNullable<NewFeedback["error_type"]>;
type FeedbackQuery = NonNullable<paths["/v1/feedback"]["get"]["parameters"]["query"]>;

// A Record over the generated type: a value added or removed in the API fails the build.
export const ERROR_TYPES: Record<ErrorType, string> = {
  wrong_answer: "Yanlış cevap",
  missing_information: "Eksik bilgi",
  wrong_source: "Yanlış kaynak",
  wrong_action: "Yanlış işlem",
  unsafe: "Güvensiz",
  other: "Diğer",
};

const runPath = (runId: string): string => `/api/v1/runs/${encodeURIComponent(runId)}`;

export const getContent = (runId: string): Promise<RunContent> =>
  request(`${runPath(runId)}/content`);

/** The newest 1000 that match: more than the review screen ever walks through. */
export const listFeedback = (params: FeedbackQuery): Promise<Feedback[]> =>
  request(`/api/v1/feedback${query({ ...params, limit: 1000 })}`);

export const sendFeedback = (runId: string, body: NewFeedback): Promise<Feedback> =>
  request(`${runPath(runId)}/feedback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
