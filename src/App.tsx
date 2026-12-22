import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ApiError, request } from "./api/client";
import { AgentPage } from "./pages/AgentPage";
import { AgentsPage } from "./pages/AgentsPage";
import { RunPage } from "./pages/RunPage";
import { RunsPage } from "./pages/RunsPage";
import { SessionContext } from "./session";
import type { Session } from "./session";
import { ErrorBox, Loading } from "./ui";

const ROLE_LABELS: Record<string, string> = {
  viewer: "izleyen",
  developer: "geliştiren",
  approver: "onaylayan",
  security: "güvenlik",
};

function subscribe(changed: () => void) {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
}

function Page({ hash }: { hash: string }) {
  const [, section, id] = hash.split("/");
  if (section === "agentlar") {
    return id ? <AgentPage key={id} name={decodeURIComponent(id)} /> : <AgentsPage />;
  }
  return id ? <RunPage key={id} runId={decodeURIComponent(id)} /> : <RunsPage />;
}

async function logout() {
  const { url } = await request<{ url: string }>("/auth/logout", { method: "POST" });
  location.assign(url);
}

export function App() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const main = useRef<HTMLElement>(null);
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () =>
      request<Session>("/api/session").catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }),
    staleTime: Infinity,
  });
  useEffect(() => main.current?.focus(), [hash]);

  if (session.isPending) return <Loading />;
  if (session.error) return <ErrorBox error={session.error} />;
  if (!session.data) {
    return (
      <main className="login">
        <h1>Agent Konsolu</h1>
        <p>Devam etmek için kurum hesabınızla giriş yapın.</p>
        <a className="button" href={`/auth/login?return=${encodeURIComponent(hash)}`}>
          Kurum girişi
        </a>
      </main>
    );
  }
  const { user } = session.data;
  const agents = hash.startsWith("#/agentlar");
  return (
    <SessionContext value={session.data}>
      <header>
        <strong>Agent Konsolu</strong>
        <nav aria-label="Ana menü">
          <a href="#/calismalar" aria-current={agents ? undefined : "page"}>
            Çalışmalar
          </a>
          <a href="#/agentlar" aria-current={agents ? "page" : undefined}>
            Agent'lar
          </a>
        </nav>
        <span className="who">
          {user.sub} · {user.tenant} ·{" "}
          {user.roles.map((role) => ROLE_LABELS[role] ?? role).join(", ")}
        </span>
        <button type="button" onClick={() => void logout()}>
          Çıkış
        </button>
      </header>
      <main ref={main} tabIndex={-1}>
        <Page hash={hash} />
      </main>
    </SessionContext>
  );
}
