import { describe, expect, it } from "vitest";
import type { Run } from "../src/api/client";
import type { FleetAgent } from "../src/api/fleet";
import type { Feedback } from "../src/api/review";
import { flags, sortFleet, successRate } from "../src/fleet";
import { buildQueue } from "../src/review";

const run = (run_id: string, status: Run["status"] = "completed") => ({ run_id, status }) as Run;
const label = (run_id: string, source: Feedback["source"], value: Feedback["label"] = "wrong") =>
  ({ run_id, source, label: value, reason: `${source} dedi` }) as Feedback;

describe("review queue", () => {
  it("puts marked runs first and drops the runs an expert has labelled", () => {
    const wrong = [label("m1", "user"), label("m1", "rule"), label("x", "expert")];
    const labelled = [label("x", "expert"), label("done", "expert", "correct")];
    const runs = [run("r1"), run("x"), run("done"), run("m1"), run("r2", "handed_off")];
    const queue = buildQueue(wrong, labelled, runs, () => 0);
    expect(queue.map((i) => i.runId)).toEqual(["m1", "r1", "r2"]);
    expect(queue[0]!.marked).toEqual({ source: "user", reason: "user dedi" });
  });

  it("shuffles the sample", () => {
    const numbers = [0.9, 0.1, 0.5];
    const queue = buildQueue([], [], [run("a"), run("b"), run("c")], () => numbers.shift()!);
    expect(queue.map((i) => i.runId)).toEqual(["b", "c", "a"]);
  });
});

const agent = (name: string, over: Partial<FleetAgent> = {}): FleetAgent => ({
  agent: name,
  owner: "ekip",
  risk: null,
  published_version: null,
  runs: 0,
  completed: 0,
  failed: 0,
  cost_usd: 0,
  last_run_at: null,
  last_eval_score: null,
  team_budget_usd: null,
  team_spend_usd: null,
  ...over,
});

describe("fleet", () => {
  it("finds the most expensive agents first", () => {
    const agents = [agent("a", { cost_usd: 1 }), agent("b", { cost_usd: 9 }), agent("c")];
    expect(sortFleet(agents, "cost_usd").map((a) => a.agent)).toEqual(["b", "a", "c"]);
  });

  it("puts unknown success and score last", () => {
    const agents = [agent("a"), agent("b", { completed: 1, failed: 1, last_eval_score: 0.2 })];
    expect(sortFleet(agents, "success").map((a) => a.agent)).toEqual(["b", "a"]);
    expect(sortFleet(agents, "score").map((a) => a.agent)).toEqual(["b", "a"]);
    expect(successRate(agents[0]!)).toBeNull();
    expect(successRate(agents[1]!)).toBe(0.5);
  });

  it("marks ownerless and idle agents", () => {
    const now = Date.parse("2026-12-23T00:00:00Z");
    expect(flags(agent("a", { owner: null }), now)).toEqual([
      "Sahipsiz",
      "30 gündür kullanılmıyor",
    ]);
    expect(flags(agent("a", { last_run_at: "2026-12-20T00:00:00Z" }), now)).toEqual([]);
  });
});
