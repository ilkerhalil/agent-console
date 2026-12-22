import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { requestUnfreeze, unfreeze } from "../api/client";
import { parseUnfreezeRequest } from "../api/docket";
import { formatTime } from "../logic";
import { useSession } from "../session";
import { Confirm, ErrorBox } from "../ui";

/**
 * Two people, enforced by docket. platform-api has no read of a pending request; asking returns
 * the pending one if there is one, so that is how the second person sees who asked.
 */
export function Unfreeze({ name }: { name: string }) {
  const client = useQueryClient();
  const { user, has } = useSession();
  const [dialog, setDialog] = useState<"request" | "confirm" | null>(null);
  const ask = useMutation({
    mutationFn: async (reason: string) =>
      parseUnfreezeRequest(await requestUnfreeze(user.tenant, name, reason)),
    onSuccess: () => setDialog(null),
  });
  const approve = useMutation({
    mutationFn: (requestId: number) => unfreeze(user.tenant, name, { request_id: requestId }),
    onSuccess: async () => {
      setDialog(null);
      await client.invalidateQueries({ queryKey: ["agent", name] });
    },
  });
  const pending = ask.data;
  const mine = pending?.requested_by === user.sub;

  return (
    <section aria-labelledby="unfreeze-title">
      <h2 id="unfreeze-title">Yeniden açma (iki kişi)</h2>
      <p>Bir kişi ister, başka bir güvenlik yetkilisi onaylar.</p>
      <button type="button" onClick={() => (ask.reset(), setDialog("request"))}>
        Açma isteği aç ya da bekleyeni göster
      </button>
      {pending && (
        <div className="summary" role="status">
          <p>
            İstek no {pending.request_id}. İsteyen: <strong>{pending.requested_by}</strong>. Son
            geçerlilik: {formatTime(pending.expires_at)}.
          </p>
          {mine && <p>Bu isteği siz açtınız. Başka bir güvenlik yetkilisi onaylamalı.</p>}
          {!mine && !has("security") && <p>Bir güvenlik yetkilisinin onayı bekleniyor.</p>}
          {!mine && has("security") && (
            <button
              type="button"
              className="danger"
              onClick={() => (approve.reset(), setDialog("confirm"))}
            >
              Onayla ve aç
            </button>
          )}
        </div>
      )}
      {!dialog && <ErrorBox error={approve.error} />}
      {dialog === "request" && (
        <Confirm
          title={`${name} için açma isteği`}
          confirmLabel="İsteği gönder"
          askReason
          busy={ask.isPending}
          error={ask.error}
          onConfirm={(reason) => ask.mutate(reason)}
          onClose={() => setDialog(null)}
        >
          <p>
            Bekleyen bir istek varsa o gösterilir ve yazdığınız neden kaydedilmez. Yoksa sizin
            adınıza yeni bir istek açılır ve onu siz onaylayamazsınız.
          </p>
        </Confirm>
      )}
      {dialog === "confirm" && pending && (
        <Confirm
          title={`${name} yeniden açılsın mı?`}
          confirmLabel="Aç"
          busy={approve.isPending}
          error={approve.error}
          onConfirm={() => approve.mutate(pending.request_id)}
          onClose={() => setDialog(null)}
        >
          <p>
            {pending.requested_by} istedi (istek no {pending.request_id}). Onaylarsanız agent yeni
            çalışma kabul eder.
          </p>
        </Confirm>
      )}
    </section>
  );
}
