import { useQuery } from "@tanstack/react-query";
import { getAgent } from "../api/client";
import { parseAgent } from "../api/docket";
import type { AgentDetail } from "../api/docket";
import { formatTime } from "../logic";
import { useSession } from "../session";
import { ErrorBox, Loading } from "../ui";
import { Freeze } from "./Freeze";
import { Unfreeze } from "./Unfreeze";

function FreezeState({ freeze }: { freeze: AgentDetail["freeze"] }) {
  return (
    <section aria-labelledby="state-title" className={freeze.frozen ? "frozen" : undefined}>
      <h2 id="state-title">{freeze.frozen ? "Agent durdurulmuş" : "Agent çalışabilir durumda"}</h2>
      {freeze.frozen ? (
        <dl>
          <dt>Durduran</dt>
          <dd>{freeze.by}</dd>
          <dt>Zaman</dt>
          <dd>{formatTime(freeze.since)}</dd>
          <dt>Neden</dt>
          <dd>{freeze.reason}</dd>
        </dl>
      ) : (
        freeze.by && (
          <p>
            Son yeniden açma: {freeze.by}, {formatTime(freeze.since)}
          </p>
        )
      )}
    </section>
  );
}

export function AgentPage({ name }: { name: string }) {
  const { user, has } = useSession();
  const detail = useQuery({
    queryKey: ["agent", name],
    queryFn: async () => parseAgent(await getAgent(user.tenant, name)),
    refetchInterval: 5000,
  });
  return (
    <>
      <h1>{name}</h1>
      <ErrorBox error={detail.error} />
      {detail.isPending && <Loading />}
      {detail.data && (
        <>
          <p>{detail.data.agent.purpose}</p>
          <p className="note">
            Sahip ekip: {detail.data.agent.owner_team} · Yayındaki sürüm:{" "}
            {detail.data.active.semver ?? "—"} ·{" "}
            <a href="#/calismalar">Çalışmalar listesi</a>
            {has("developer") && (
              <>
                {" · "}
                <a href={`#/duzenle/${encodeURIComponent(name)}`}>Düzenle</a>
              </>
            )}
          </p>
          <FreezeState freeze={detail.data.freeze} />
          {has("developer", "security") && (
            <>
              {/* Stays mounted when frozen so that the counts remain on screen. */}
              <Freeze name={name} frozen={detail.data.freeze.frozen} />
              {detail.data.freeze.scope === "agent" && <Unfreeze name={name} />}
              {detail.data.freeze.scope === "tenant" && (
                <p className="note">
                  Bütün kiracı durdurulmuş. Kiracı genelindeki durdurma bu ekrandan açılamaz.
                </p>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
