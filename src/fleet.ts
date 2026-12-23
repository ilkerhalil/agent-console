import type { FleetAgent } from "./api/fleet";

const DAY = 24 * 3600 * 1000;

/** Share of finished runs that completed; null when none finished either way. */
export function successRate({ completed, failed }: FleetAgent): number | null {
  return completed + failed === 0 ? null : completed / (completed + failed);
}

export function flags(agent: FleetAgent, now: number): string[] {
  const idle = !agent.last_run_at || now - Date.parse(agent.last_run_at) > 30 * DAY;
  const over =
    agent.team_budget_usd != null && (agent.team_spend_usd ?? 0) > agent.team_budget_usd;
  return [
    ...(agent.owner ? [] : ["Sahipsiz"]),
    ...(idle ? ["30 gündür kullanılmıyor"] : []),
    ...(over ? ["Ekip bütçesi aşıldı"] : []),
  ];
}

export type SortKey = "cost_usd" | "runs" | "success" | "score" | "agent";

const VALUE: Record<Exclude<SortKey, "agent">, (a: FleetAgent) => number> = {
  cost_usd: (a) => a.cost_usd,
  runs: (a) => a.runs,
  success: (a) => successRate(a) ?? -1,
  score: (a) => a.last_eval_score ?? -1,
};

/** Names ascend; numbers descend, unknown values last. */
export function sortFleet(agents: FleetAgent[], key: SortKey): FleetAgent[] {
  const byName = (a: FleetAgent, b: FleetAgent) => a.agent.localeCompare(b.agent, "tr");
  return agents.toSorted(
    key === "agent" ? byName : (a, b) => VALUE[key](b) - VALUE[key](a) || byName(a, b),
  );
}
