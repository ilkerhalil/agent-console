import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { decideApproval, getApproval } from "../api/approvals";
import type { ApprovalDetail, Decision } from "../api/approvals";
import { ApiError } from "../api/client";
import {
  APPROVAL_STATUS,
  argsDigest,
  decideErrorText,
  hasHidden,
  timeLeft,
  visible,
} from "../approval";
import { Arguments, Changes } from "../Arguments";
import { formatTime } from "../logic";
import { useSession } from "../session";
import { Confirm, ErrorBox, Loading, Requester, Tainted } from "../ui";
import { useNow } from "../useNow";

function Facts({ approval, left }: { approval: ApprovalDetail; left: string }) {
  return (
    <dl className="facts">
      <dt>Araç</dt>
      <dd>{approval.tool}</dd>
      <dt>Agent</dt>
      <dd>{approval.agent}</dd>
      <dt>Kimin adına</dt>
      <dd>
        <Requester approval={approval} />
      </dd>
      <dt>Çalışma</dt>
      <dd>
        <a href={`#/calismalar/${approval.run_id}`}>{approval.run_id}</a>
      </dd>
      <dt>İstenme</dt>
      <dd>{formatTime(approval.created_at)}</dd>
      {approval.status === "pending" && (
        <>
          <dt>Kalan süre</dt>
          <dd data-testid="time-left">{left}</dd>
        </>
      )}
    </dl>
  );
}

function State({ approval, expired }: { approval: ApprovalDetail; expired: boolean }) {
  if (expired) {
    return (
      <p role="status" className="summary">
        Süresi doldu. Artık karar verilemez; çalışma reddedilmiş olarak kapanır.
      </p>
    );
  }
  if (approval.status === "pending") return null;
  return (
    <p role="status" className="summary">
      Bu onay artık beklemede değil: {APPROVAL_STATUS[approval.status]}.
      {approval.decided_by && ` Karar veren: ${approval.decided_by}.`}
      {approval.reason && ` Neden: ${visible(approval.reason)}`}
    </p>
  );
}

export function ApprovalPage({ id }: { id: string }) {
  const client = useQueryClient();
  const { has } = useSession();
  const now = useNow();
  const [choice, setChoice] = useState<Decision | null>(null);
  const sent = useRef(false);
  const query = useQuery({
    queryKey: ["approval", id],
    queryFn: () => getApproval(id),
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 3000 : false),
  });
  const decide = useMutation({
    mutationFn: ({ decision, reason }: { decision: Decision; reason: string }) =>
      decideApproval(id, decision, reason),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ["approval", id] });
      void client.invalidateQueries({ queryKey: ["approvals"] });
      setChoice(null);
      sent.current = false;
    },
  });

  const approval = query.data;
  const expired =
    approval !== undefined &&
    (approval.status === "expired" ||
      (approval.status === "pending" && Date.parse(approval.expires_at) <= now));
  const open = approval?.status === "pending" && !expired;
  const matches =
    approval !== undefined &&
    argsDigest(approval.tool, approval.arguments) === approval.args_digest;
  const error = decide.error instanceof ApiError ? decide.error : null;

  return (
    <>
      <p>
        <a href="#/onaylar">← Onay kutusu</a>
      </p>
      <ErrorBox error={query.error} />
      {query.isPending && <Loading />}
      {approval && (
        <>
          <h1>{visible(approval.summary)}</h1>
          {approval.tainted && (
            <div className="warning">
              <Tainted />
              <p>
                İstek dışarıdan gelen metinden etkilenmiş olabilir. Onaylamadan önce her değeri
                kontrol edin.
              </p>
            </div>
          )}
          {decide.isSuccess && (
            <p role="status" className="summary">
              {decide.data.status === "denied"
                ? "Reddettiniz. Neden agent'a iletilecek."
                : "Onayladınız. Çalışma devam edecek."}
            </p>
          )}
          <ErrorBox error={decide.error} text={error ? decideErrorText(error) : undefined} />
          {!decide.isSuccess && <State approval={approval} expired={expired} />}
          <Facts approval={approval} left={timeLeft(approval.expires_at, now)} />
          <Changes args={approval.arguments} />
          <section aria-labelledby="args-title">
            <h2 id="args-title">Onaylanacak girdiler</h2>
            {hasHidden(approval.arguments) && (
              <p className="warning">
                Girdilerde görünmeyen karakter var; ⟨U+…⟩ olarak gösteriliyor.
              </p>
            )}
            <div className="arguments" data-testid="arguments">
              <Arguments args={approval.arguments} />
            </div>
            <p className="note">
              Özet: <code>{approval.args_digest}</code>
            </p>
          </section>
          {!matches && (
            <div className="error" role="alert">
              <strong>
                Ekrandaki girdiler onaylanacak özetle uyuşmuyor. Onaylamayın, platform ekibine
                bildirin.
              </strong>
            </div>
          )}
          {open && has("approver") && (
            <>
              <p className="note">Çalışmayı başlatan kişi karar veremez.</p>
              <div className="actions start">
                <button type="button" disabled={!matches} onClick={() => setChoice("approve")}>
                  Onayla
                </button>
                <button type="button" className="danger" onClick={() => setChoice("deny")}>
                  Reddet
                </button>
              </div>
            </>
          )}
          {open && !has("approver") && (
            <p className="note">Karar vermek için onaylayan rolü gerekir.</p>
          )}
        </>
      )}
      {approval && open && choice && (
        <Confirm
          title={choice === "approve" ? "İşlem onaylansın mı?" : "İşlem reddedilsin mi?"}
          confirmLabel={choice === "approve" ? "Onayla" : "Reddet"}
          tone={choice === "approve" ? "primary" : "danger"}
          askReason={choice === "deny"}
          busy={decide.isPending}
          error={null}
          onConfirm={(reason) => {
            // The disabled button is too late for two clicks in the same frame.
            if (sent.current) return;
            sent.current = true;
            decide.mutate({ decision: choice, reason });
          }}
          onClose={() => setChoice(null)}
        >
          <p>{visible(approval.summary)}</p>
          {approval.tainted && <Tainted />}
        </Confirm>
      )}
    </>
  );
}
