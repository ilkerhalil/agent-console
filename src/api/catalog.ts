/** Changes to agent-catalog. They become pull requests; nothing is published from the console. */
import { request } from "./client";
import type { components } from "./schema";

export type CatalogFile = components["schemas"]["File"];
export type Tool = components["schemas"]["Tool"];
export type ChangeIn = components["schemas"]["ChangeIn"];
export type Change = components["schemas"]["Change"];
export type ChangeState = components["schemas"]["ChangeState"];
export type TestCaseDraft = components["schemas"]["TestCaseDraft"];
export type TestCase = components["schemas"]["Case"];

export const getFiles = (agent: string) =>
  request<components["schemas"]["Files"]>(
    `/api/v1/catalog/agents/${encodeURIComponent(agent)}/files`,
  );

export const listTools = (): Promise<Tool[]> => request("/api/v1/catalog/tools");

export const createChange = (body: ChangeIn, key: string): Promise<Change> =>
  request("/api/v1/catalog/changes", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify(body),
  });

export const getChange = (id: string): Promise<ChangeState> =>
  request(`/api/v1/catalog/changes/${encodeURIComponent(id)}`);

const testCasePath = (runId: string): string =>
  `/api/v1/runs/${encodeURIComponent(runId)}/test-case`;

/** Built from the run on every read and stored nowhere. */
export const getTestCaseDraft = (runId: string): Promise<TestCaseDraft> =>
  request(testCasePath(runId));

export const addTestCase = (
  runId: string,
  rewritten: TestCase,
  checks: Record<string, unknown>[],
): Promise<Change> =>
  request(testCasePath(runId), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ case: rewritten, checks, invented_data: true }),
  });
