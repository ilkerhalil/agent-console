import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client";
import type { Run } from "../src/api/client";
import { parseAgent } from "../src/api/docket";
import { countCut, errorText, runDuration, runsQuery, toSteps } from "../src/logic";

const run = (id: string, fields: Partial<Run> = {}): Run =>
  ({
  run_id: id,
  tenant: "acme",
  agent: "a",
  version: "1.0.0",
  package_digest: "sha256:x",
  env: "pilot",
  status: "completed",
  subject_type: "employee",
  subject_hash: "h",
  trigger: "api",
  chain: ["a"],
  trace_id: "t",
  created_at: "2030-03-10T12:00:00",
    ...fields,
  }) as Run;

describe("runs", () => {
  it("asks for whole local days and leaves empty dates out", () => {
    const filter = { agent: "a", status: "", version: "2.0.0", from: "2030-03-10", to: "" };
    expect(runsQuery({ ...filter, to: "2030-03-10" })).toMatchObject({
      agent: "a",
      version: "2.0.0",
      created_from: new Date(2030, 2, 10).toISOString(),
      created_to: new Date(2030, 2, 11).toISOString(),
    });
    expect(runsQuery({ ...filter, from: "" }).created_from).toBeUndefined();
  });

  it("measures duration only for started runs", () => {
    expect(runDuration(run("q"))).toBe("—");
    const done = { started_at: "2030-01-01T00:00:00Z", finished_at: "2030-01-01T00:01:05Z" };
    expect(runDuration(run("d", done))).toBe("1 dk 5 sn");
  });

  it("counts only the runs this freeze cut", () => {
    expect(countCut([run("a")], [run("a"), run("b"), run("c")])).toBe(2);
  });
});

it("merges the events of a step and keeps the reason of a refused call", () => {
  const at = (seq: number, type: "step_started" | "step_finished" | "message_delta", data = {}) => ({
    run_id: "r",
    seq,
    type,
    ts: "2030-01-01T00:00:00Z",
    data,
  });
  const steps = toSteps([
    at(1, "step_started", { step: 1, tool: "tickets.delete" }),
    at(2, "message_delta", { name: "heartbeat" }),
    at(3, "step_finished", { step: 1, name: "tickets.delete", status: "denied", summary: "no" }),
  ]);
  expect(steps).toHaveLength(1);
  expect(steps[0]).toMatchObject({ name: "tickets.delete", status: "denied", summary: "no" });
});

it("says 403, 409, 423 and 503 in words, also for unknown codes", () => {
  for (const status of [403, 409, 423, 503]) {
    expect(errorText(new ApiError(status, "new_code", "x"))).not.toBe("İstek başarısız oldu.");
  }
  expect(errorText(new ApiError(409, "self_approval", "x"))).toContain("onaylayamaz");
});

it("rejects a docket answer whose fields changed", () => {
  const detail = {
    agent: { name: "a", purpose: "p", owner_team: "o" },
    active: { semver: null },
    freeze: { frozen: false, scope: null, reason: null, since: null, by: null },
  };
  expect(parseAgent(detail)).toBe(detail);
  expect(() => parseAgent({ ...detail, freeze: { is_frozen: false } })).toThrow(ApiError);
});
