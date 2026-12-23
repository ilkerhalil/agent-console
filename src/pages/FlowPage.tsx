import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError } from "../api/client";
import { decideStep, getFlowRun } from "../api/flows";
import type { FlowDecision, FlowDetail, FlowStep } from "../api/flows";
import { visible } from "../approval";
import { Arguments } from "../Arguments";
import { FLOW_STATUS, flowErrorText, STEP_REASON, STEP_STATUS } from "../flow";
import { formatTime } from "../logic";
import { useSession } from "../session";
import { Confirm, ErrorBox, Loading } from "../ui";

function Steps({ steps }: { steps: FlowStep[] }) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="Akış adımları">
      <table>
        <thead>
          <tr>
            <th>Adım</th>
            <th>Durum</th>
            <th>Çalışma</th>
            <th>Karar ve açıklama</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step) => (
            <tr key={`${step.step_id}-${step.round}`}>
              <td>
                {step.step_id}
                {step.round > 0 && ` (${step.round + 1}. tur)`}
              </td>
              <td>{STEP_STATUS[step.status] ?? step.status}</td>
              <td>
                {step.run_id ? <a href={`#/calismalar/${step.run_id}`}>Çalışmayı aç</a> : "—"}
              </td>
              <td>
                {step.decided_by}
                {step.comment && `: ${visible(step.comment)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What the finished steps produced: what the person says yes or no to. */
function Outputs({ steps }: { steps: FlowStep[] }) {
  const done = steps.filter((step) => step.output);
  if (done.length === 0) return null;
  return (
    <section aria-labelledby="outputs-title">
      <h2 id="outputs-title">Adımların çıktıları</h2>
      {done.map((step) => (
        <figure key={`${step.step_id}-${step.round}`}>
          <figcaption>{step.step_id}</figcaption>
          <div className="arguments">
            <Arguments args={step.output!} />
          </div>
        </figure>
      ))}
    </section>
  );
}

function Decision({ flow, step }: { flow: FlowDetail; step: FlowStep }) {
  const client = useQueryClient();
  const { has } = useSession();
  const [comment, setComment] = useState("");
  const [choice, setChoice] = useState<FlowDecision | null>(null);
  const sent = useRef(false);
  const decide = useMutation({
    mutationFn: (decision: FlowDecision) =>
      decideStep(flow.flow_run_id, step.step_id, decision, comment.trim()),
    onSuccess: (data) => client.setQueryData(["flow", flow.flow_run_id], data),
    onSettled: () => {
      setChoice(null);
      sent.current = false;
      void client.invalidateQueries({ queryKey: ["flow", flow.flow_run_id] });
      void client.invalidateQueries({ queryKey: ["flows"] });
    },
  });
  const error = decide.error instanceof ApiError ? decide.error : null;

  return (
    <section aria-labelledby="decision-title" className="warning">
      <h2 id="decision-title">{step.question ? visible(step.question) : "Karar bekleniyor"}</h2>
      {step.reason && step.reason !== "step" && (
        <p>{STEP_REASON[step.reason] ?? `Adım hata verdi: ${step.reason}`}</p>
      )}
      <ErrorBox error={decide.error} text={error ? flowErrorText(error) : undefined} />
      {has("approver") ? (
        <>
          <label>
            Açıklama (reddederken zorunlu)
            <textarea
              rows={3}
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          <p className="note">Akışı başlatan kişi karar veremez.</p>
          <div className="actions start">
            <button type="button" onClick={() => setChoice("approve")}>
              Onayla
            </button>
            <button
              type="button"
              className="danger"
              disabled={!comment.trim()}
              onClick={() => setChoice("reject")}
            >
              Reddet
            </button>
          </div>
        </>
      ) : (
        <p>Karar vermek için onaylayan rolü gerekir.</p>
      )}
      {choice && (
        <Confirm
          title={choice === "approve" ? "Adım onaylansın mı?" : "Akış reddedilsin mi?"}
          confirmLabel={choice === "approve" ? "Onayla" : "Reddet"}
          tone={choice === "approve" ? "primary" : "danger"}
          busy={decide.isPending}
          error={null}
          onConfirm={() => {
            if (sent.current) return;
            sent.current = true;
            decide.mutate(choice);
          }}
          onClose={() => setChoice(null)}
        >
          <p>{comment.trim() ? `Açıklama: ${comment.trim()}` : "Açıklama yazılmadı."}</p>
        </Confirm>
      )}
    </section>
  );
}

export function FlowPage({ id }: { id: string }) {
  const flow = useQuery({
    queryKey: ["flow", id],
    queryFn: () => getFlowRun(id),
    refetchInterval: (q) =>
      ["running", "waiting_person"].includes(q.state.data?.status ?? "") ? 3000 : false,
  });
  const data = flow.data;
  return (
    <>
      <p>
        <a href="#/onaylar">← Onay kutusu</a>
      </p>
      <ErrorBox error={flow.error} />
      {flow.isPending && <Loading />}
      {data && (
        <>
          <h1>Akış: {data.flow}</h1>
          <p role="status">
            Durum: <strong>{FLOW_STATUS[data.status]}</strong> · Başlangıç:{" "}
            {formatTime(data.created_at)}
          </p>
          {data.steps
            .filter((step) => step.status === "waiting_person")
            .map((step) => (
              <Decision key={`${step.step_id}-${step.round}`} flow={data} step={step} />
            ))}
          <h2>Adımlar</h2>
          <Steps steps={data.steps} />
          <Outputs steps={data.steps} />
        </>
      )}
    </>
  );
}
