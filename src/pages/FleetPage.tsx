import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getFleet } from "../api/fleet";
import type { FleetAgent } from "../api/fleet";
import { flags, sortFleet, successRate } from "../fleet";
import type { SortKey } from "../fleet";
import { formatTime } from "../logic";
import { Empty, ErrorBox, Loading } from "../ui";

const percent = (value: number | null) => (value === null ? "—" : `%${Math.round(value * 100)}`);
const money = (value: number) => `${value.toFixed(2)} USD`;
const owner = (agent: FleetAgent) => agent.owner ?? "sahibi yok";

const COLUMNS: { label: string; sort?: SortKey }[] = [
  { label: "Agent", sort: "agent" },
  { label: "Sahip" },
  { label: "Risk" },
  { label: "Yayındaki sürüm" },
  { label: "Çalışma", sort: "runs" },
  { label: "Başarı", sort: "success" },
  { label: "Maliyet", sort: "cost_usd" },
  { label: "Son eval puanı", sort: "score" },
  { label: "Son çalışma" },
  { label: "Ekip bütçesi (bu ay)" },
  { label: "Sürümler" },
];

export function FleetPage() {
  const [days, setDays] = useState(30);
  const [sort, setSort] = useState<SortKey>("cost_usd");
  const fleet = useQuery({
    queryKey: ["fleet", days],
    queryFn: () => getFleet(new Date(Date.now() - days * 24 * 3600 * 1000).toISOString()),
    refetchInterval: 60_000,
  });
  const agents = fleet.data?.agents;
  const top = agents && sortFleet(agents, "cost_usd").filter((a) => a.cost_usd > 0).slice(0, 3);
  const now = fleet.dataUpdatedAt;

  return (
    <>
      <h1>Filo</h1>
      <div className="filters">
        <label>
          Dönem
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Son 7 gün</option>
            <option value={30}>Son 30 gün</option>
            <option value={90}>Son 90 gün</option>
          </select>
        </label>
      </div>
      <ErrorBox error={fleet.error} />
      {fleet.isPending && <Loading />}
      {agents?.length === 0 && <Empty>Kayıtlı agent yok.</Empty>}
      {top && top.length > 0 && (
        <section aria-labelledby="top-title" className="summary">
          <h2 id="top-title">En pahalı {top.length} agent</h2>
          <ol>
            {top.map((a) => (
              <li key={a.agent}>
                <strong>{a.agent}</strong>: {money(a.cost_usd)}, sahibi {owner(a)}
              </li>
            ))}
          </ol>
        </section>
      )}
      {agents && agents.length > 0 && (
        <>
          <div className="scroll" tabIndex={0} role="region" aria-label="Agent tablosu">
            <table>
              <thead>
                <tr>
                  {COLUMNS.map((column) => (
                    <th
                      key={column.label}
                      aria-sort={
                        column.sort !== sort
                          ? undefined
                          : sort === "agent"
                            ? "ascending"
                            : "descending"
                      }
                    >
                      {column.sort ? (
                        <button type="button" onClick={() => setSort(column.sort!)}>
                          {column.label}
                          {column.sort === sort && (sort === "agent" ? " ↑" : " ↓")}
                        </button>
                      ) : (
                        column.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortFleet(agents, sort).map((a) => (
                  <tr key={a.agent}>
                    <td>
                      <a href={`#/agentlar/${encodeURIComponent(a.agent)}`}>{a.agent}</a>
                      {flags(a, now).map((flag) => (
                        <span key={flag} className="flag">
                          {flag}
                        </span>
                      ))}
                    </td>
                    <td>{owner(a)}</td>
                    <td>{a.risk ?? "—"}</td>
                    <td>{a.published_version ?? "—"}</td>
                    <td>{a.runs}</td>
                    <td>{percent(successRate(a))}</td>
                    <td className="nowrap">{money(a.cost_usd)}</td>
                    <td>{percent(a.last_eval_score)}</td>
                    <td>{formatTime(a.last_run_at)}</td>
                    <td className="nowrap">
                      {a.team_budget_usd == null
                        ? "—"
                        : `${money(a.team_spend_usd ?? 0)} / ${money(a.team_budget_usd)}`}
                    </td>
                    <td>
                      <a href={`#/filo/${encodeURIComponent(a.agent)}`}>Karşılaştır</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">
            Başarı: tamamlanan / (tamamlanan + başarısız). Maliyet ve sayılar seçili dönemin bütün
            çalışmalarından.
          </p>
        </>
      )}
    </>
  );
}
