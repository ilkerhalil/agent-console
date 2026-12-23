import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getVersions } from "../api/fleet";
import type { VersionLine } from "../api/fleet";
import { formatDuration } from "../logic";
import { Empty, ErrorBox, Loading } from "../ui";

const percent = (v: number | null | undefined) => (v == null ? "—" : `%${Math.round(v * 100)}`);
const money = (v: number) => `${v.toFixed(4)} USD`;
const seconds = (v: number | null | undefined) => (v == null ? "—" : formatDuration(v * 1000));

const METRICS: [string, (line: VersionLine) => string][] = [
  ["Son eval puanı", (l) => percent(l.last_eval_score)],
  ["Çalışma", (l) => String(l.runs)],
  ["Başarı (biten çalışmalarda)", (l) => percent(l.success_rate)],
  ["Yanlış bulunma oranı", (l) => percent(l.wrong_feedback_ratio)],
  ["Toplam maliyet", (l) => money(l.cost_usd ?? 0)],
  ["Çalışma başına maliyet", (l) => (l.runs ? money((l.cost_usd ?? 0) / l.runs) : "—")],
  ["Süre, ortanca", (l) => seconds(l.p50_seconds)],
  ["Süre, p95", (l) => seconds(l.p95_seconds)],
];

function Compare({ versions }: { versions: VersionLine[] }) {
  // Newest first from the API: the previous version on the left, the newest on the right.
  const [chosen, setChosen] = useState([
    (versions[1] ?? versions[0]!).version,
    versions[0]!.version,
  ]);
  const lines = chosen.map((v) => versions.find((line) => line.version === v) ?? versions[0]!);
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="Sürüm karşılaştırması">
      <table>
        <thead>
          <tr>
            <th>Ölçü</th>
            {chosen.map((value, side) => (
              <th key={side}>
                <label>
                  {side === 0 ? "Sürüm A" : "Sürüm B"}
                  <select
                    value={value}
                    onChange={(e) =>
                      setChosen((old) => old.map((v, i) => (i === side ? e.target.value : v)))
                    }
                  >
                    {versions.map((line) => (
                      <option key={line.version}>{line.version}</option>
                    ))}
                  </select>
                </label>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {METRICS.map(([label, show]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {lines.map((line, side) => (
                <td key={side}>{show(line)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function VersionsPage({ agent }: { agent: string }) {
  const versions = useQuery({ queryKey: ["versions", agent], queryFn: () => getVersions(agent) });
  return (
    <>
      <p>
        <a href="#/filo">← Filo</a>
      </p>
      <h1>{agent}: sürüm karşılaştırması</h1>
      <p className="note">Canlı ölçüler son 30 günün çalışmalarındandır.</p>
      <ErrorBox error={versions.error} />
      {versions.isPending && <Loading />}
      {versions.data?.versions.length === 0 && <Empty>Sürüm yok.</Empty>}
      {versions.data && versions.data.versions.length > 0 && (
        <Compare versions={versions.data.versions} />
      )}
    </>
  );
}
