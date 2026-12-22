import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listRuns } from "../api/client";
import type { RunStatus } from "../api/client";
import { filterRuns, formatTime, runDuration, RUN_LIMIT } from "../logic";
import { STATUS_LABELS } from "../status";
import { Empty, ErrorBox, Loading, Status } from "../ui";

const EMPTY = { agent: "", status: "", version: "", from: "", to: "" };

export function RunsPage() {
  const [filter, setFilter] = useState(EMPTY);
  const { agent, status } = filter;
  const runs = useQuery({
    queryKey: ["runs", agent, status],
    queryFn: () => listRuns({ agent, status, limit: RUN_LIMIT }),
    refetchInterval: 5000,
  });
  const shown = runs.data && filterRuns(runs.data, filter);
  const field = (name: keyof typeof EMPTY) => ({
    value: filter[name],
    onChange: (e: { target: { value: string } }) =>
      setFilter((old) => ({ ...old, [name]: e.target.value })),
  });

  return (
    <>
      <h1>Çalışmalar</h1>
      <form className="filters" aria-label="Süzgeçler" onSubmit={(e) => e.preventDefault()}>
        <label>
          Agent
          <input {...field("agent")} placeholder="tam ad" />
        </label>
        <label>
          Durum
          <select {...field("status")}>
            <option value="">Hepsi</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value as RunStatus}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sürüm
          <input {...field("version")} placeholder="1.2.0" />
        </label>
        <label>
          Başlangıç tarihi
          <input type="date" {...field("from")} />
        </label>
        <label>
          Bitiş tarihi
          <input type="date" {...field("to")} />
        </label>
        <button type="button" onClick={() => setFilter(EMPTY)}>
          Temizle
        </button>
      </form>
      <ErrorBox error={runs.error} />
      {runs.isPending && <Loading />}
      {runs.data?.length === RUN_LIMIT && (
        <p className="note">
          Yalnız en yeni {RUN_LIMIT} çalışma getirildi. Sürüm ve tarih süzgeçleri bunların içinde
          arar.
        </p>
      )}
      {shown?.length === 0 && <Empty>Bu süzgeçlere uyan çalışma yok.</Empty>}
      {shown && shown.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Çalışma</th>
              <th>Agent</th>
              <th>Sürüm</th>
              <th>Durum</th>
              <th>Süre</th>
              <th>Maliyet (USD)</th>
              <th>Başlatan</th>
              <th>Oluşturulma</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((run) => (
              <tr key={run.run_id}>
                <td>
                  <a href={`#/calismalar/${run.run_id}`} title={run.run_id}>
                    {run.run_id.slice(0, 12)}…
                  </a>
                </td>
                <td>
                  <a href={`#/agentlar/${encodeURIComponent(run.agent)}`}>{run.agent}</a>
                </td>
                <td>{run.version}</td>
                <td>
                  <Status status={run.status} />
                </td>
                <td>{runDuration(run)}</td>
                <td>{(run.cost_usd ?? 0).toFixed(4)}</td>
                <td title={run.subject_hash}>
                  {run.subject_type === "system" ? "servis" : "çalışan"}{" "}
                  <code>{run.subject_hash.slice(0, 10)}</code>
                </td>
                <td>{formatTime(run.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
