import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { RunEvent } from "../../../platform-ops/contracts/typescript";
import { cancelRun, getRun } from "../api/client";
import type { Run } from "../api/client";
import { followEvents } from "../api/sse";
import type { StreamState } from "../api/sse";
import { formatDuration, formatTime, runDuration, stepStatusText, toSteps } from "../logic";
import { useSession } from "../session";
import { isTerminal } from "../status";
import { Confirm, Empty, ErrorBox, Loading, Status } from "../ui";

const STREAM_LABELS: Record<StreamState, string> = {
  connecting: "Bağlanıyor…",
  live: "Canlı",
  reconnecting: "Bağlantı koptu, yeniden bağlanılıyor…",
  done: "Akış tamamlandı",
  unauthorized: "Oturum bitti",
  failed: "Adımlar okunamadı",
};

function useRunEvents(runId: string) {
  const client = useQueryClient();
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [state, setState] = useState<StreamState>("connecting");
  useEffect(() => {
    const controller = new AbortController();
    void followEvents(runId, {
      signal: controller.signal,
      onState: (next) => {
        setState(next);
        if (next === "connecting") setEvents([]);
        if (next === "unauthorized") client.setQueryData(["session"], null);
      },
      onEvent: (event) => {
        setEvents((old) => [...old, event]);
        if (event.type === "status") void client.invalidateQueries({ queryKey: ["run", runId] });
      },
    });
    return () => controller.abort();
  }, [runId, client]);
  return { events, state };
}

function Facts({ run }: { run: Run }) {
  const { traceUrl } = useSession();
  return (
    <dl>
      <dt>Durum</dt>
      <dd data-testid="run-status">
        <Status status={run.status} />
      </dd>
      <dt>Agent</dt>
      <dd>
        <a href={`#/agentlar/${encodeURIComponent(run.agent)}`}>{run.agent}</a> {run.version} (
        {run.env})
      </dd>
      <dt>Başlatan</dt>
      <dd>
        {run.subject_type === "system" ? "servis" : "çalışan"} <code>{run.subject_hash}</code>
      </dd>
      <dt>Oluşturulma</dt>
      <dd>{formatTime(run.created_at)}</dd>
      <dt>Süre</dt>
      <dd>{runDuration(run)}</dd>
      <dt>Maliyet</dt>
      <dd>{(run.cost_usd ?? 0).toFixed(4)} USD</dd>
      {traceUrl && (
        <>
          <dt>İz kaydı</dt>
          <dd>
            <a
              href={traceUrl.replace("{trace_id}", encodeURIComponent(run.trace_id))}
              target="_blank"
              rel="noreferrer noopener"
            >
              Langfuse'da aç
            </a>
          </dd>
        </>
      )}
    </dl>
  );
}

/** Agent output and errors are untrusted: React renders them as text only. */
function Outcome({ run }: { run: Run }) {
  const error = run.error as { code?: unknown; message?: unknown } | null | undefined;
  return (
    <>
      {error && (
        <section aria-labelledby="error-title">
          <h2 id="error-title">Ret / hata nedeni</h2>
          <p>
            <code>{String(error.code ?? "bilinmiyor")}</code>: {String(error.message ?? "")}
          </p>
        </section>
      )}
      <section aria-labelledby="result-title">
        <h2 id="result-title">Sonuç</h2>
        {run.result == null ? (
          <Empty>{isTerminal(run.status) ? "Sonuç yok." : "Çalışma henüz bitmedi."}</Empty>
        ) : (
          <pre tabIndex={0}>
            {typeof run.result === "string" ? run.result : JSON.stringify(run.result, null, 2)}
          </pre>
        )}
      </section>
    </>
  );
}

function Steps({ events, state }: { events: RunEvent[]; state: StreamState }) {
  const steps = toSteps(events);
  return (
    <section aria-labelledby="steps-title">
      <h2 id="steps-title">Adımlar</h2>
      <p role="status" className="note">
        {STREAM_LABELS[state]}
      </p>
      {steps.length === 0 ? (
        <Empty>Henüz adım yok.</Empty>
      ) : (
        <div className="scroll" tabIndex={0} role="region" aria-label="Adım tablosu">
          <table>
            <thead>
              <tr>
                <th>Zaman</th>
                <th>Adım / araç</th>
                <th>Geçit kararı / durum</th>
                <th>Süre</th>
                <th>Açıklama / neden</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step) => {
                const refused = step.status !== null && !["ok", "finished"].includes(step.status);
                return (
                  <tr key={step.key} className={refused ? "refused" : undefined}>
                    <td>{formatTime(step.ts)}</td>
                    <td>{step.name}</td>
                    <td>{step.status === null ? "sürüyor" : stepStatusText(step.status)}</td>
                    <td>{step.durationMs === null ? "—" : formatDuration(step.durationMs)}</td>
                    <td>
                      {step.summary ?? (refused ? "Neden bildirilmedi." : "")}
                      {step.ref && <code> {step.ref}</code>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function RunPage({ runId }: { runId: string }) {
  const client = useQueryClient();
  const { has } = useSession();
  const [confirming, setConfirming] = useState(false);
  const run = useQuery({
    queryKey: ["run", runId],
    queryFn: () => getRun(runId),
    refetchInterval: (q) => (q.state.data && isTerminal(q.state.data.status) ? false : 5000),
  });
  const { events, state } = useRunEvents(runId);
  const cancel = useMutation({
    mutationFn: () => cancelRun(runId),
    onSuccess: (data) => {
      client.setQueryData(["run", runId], data);
      setConfirming(false);
    },
  });

  return (
    <>
      <h1>
        Çalışma <code>{runId}</code>
      </h1>
      <ErrorBox error={run.error} />
      {run.isPending && <Loading />}
      {run.data && (
        <>
          <Facts run={run.data} />
          {run.data.status === "waiting_approval" && has("approver", "security") && (
            <p className="summary">
              Bu çalışma onay bekliyor: <a href="#/onaylar">Onay kutusunu aç</a>
            </p>
          )}
          {!isTerminal(run.data.status) && has("developer", "security") && (
            <button type="button" onClick={() => (cancel.reset(), setConfirming(true))}>
              Çalışmayı iptal et
            </button>
          )}
          <Steps events={events} state={state} />
          <Outcome run={run.data} />
        </>
      )}
      {confirming && (
        <Confirm
          title="Çalışma iptal edilsin mi?"
          confirmLabel="İptal et"
          busy={cancel.isPending}
          error={cancel.error}
          onConfirm={() => cancel.mutate()}
          onClose={() => setConfirming(false)}
        >
          <p>Yalnız bu çalışma durur; agent yeni çalışma almaya devam eder.</p>
        </Confirm>
      )}
    </>
  );
}
