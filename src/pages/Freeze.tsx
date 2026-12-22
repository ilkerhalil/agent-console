import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { freeze, listRuns } from "../api/client";
import { countCut, RUN_LIMIT } from "../logic";
import { useSession } from "../session";
import { Confirm, ErrorBox } from "../ui";

export function Freeze({ name, frozen }: { name: string; frozen: boolean }) {
  const client = useQueryClient();
  const { user } = useSession();
  const [confirming, setConfirming] = useState(false);
  const list = (status: "frozen" | "queued") =>
    listRuns({ agent: name, status, limit: RUN_LIMIT });

  const stop = useMutation({
    mutationFn: async (reason: string) => {
      // Counting must never delay or block the stop, so its failures are swallowed.
      const before = await list("frozen").catch(() => null);
      await freeze(user.tenant, name, { reason });
      try {
        const [after, queued] = await Promise.all([list("frozen"), list("queued")]);
        return before && { cut: countCut(before, after), queued: queued.length };
      } catch {
        return null;
      }
    },
    onSuccess: () => setConfirming(false),
    onSettled: () => client.invalidateQueries({ queryKey: ["agent", name] }),
  });

  return (
    <>
      {!frozen && (
        <button
          type="button"
          className="danger"
          onClick={() => (stop.reset(), setConfirming(true))}
        >
          Durdur
        </button>
      )}
      {stop.isSuccess && frozen && (
        <p role="status" className="summary">
          {stop.data
            ? `Durduruldu. Kesilen iş: ${stop.data.cut}. Sırada kalan iş: ${stop.data.queued}.`
            : "Durduruldu. Kesilen ve sırada kalan iş sayısı okunamadı."}
        </p>
      )}
      {!confirming && <ErrorBox error={stop.error} />}
      {confirming && (
        <Confirm
          title={`${name} durdurulsun mu?`}
          confirmLabel="Durdur"
          askReason
          busy={stop.isPending}
          error={stop.error}
          onConfirm={(reason) => stop.mutate(reason)}
          onClose={() => setConfirming(false)}
        >
          <p>
            Yeni çalışma kabul edilmez, süren ve sıradaki çalışmalar kesilir. Yeniden açmak iki
            kişi gerektirir.
          </p>
        </Confirm>
      )}
    </>
  );
}
