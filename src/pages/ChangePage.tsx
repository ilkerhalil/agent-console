import { useQuery } from "@tanstack/react-query";
import { getChange } from "../api/catalog";
import { Empty, ErrorBox, Loading } from "../ui";

const CHANGE: Record<string, string> = {
  open: "Açık, inceleme bekliyor",
  merged: "Birleştirildi",
  closed: "Birleştirilmeden kapatıldı",
};

const CHECK: Record<string, string> = {
  success: "geçti",
  failure: "kaldı",
  queued: "sırada",
  in_progress: "çalışıyor",
  cancelled: "iptal edildi",
  skipped: "atlandı",
  neutral: "bilgi",
  timed_out: "süresi doldu",
  action_required: "işlem gerekiyor",
};

export function ChangePage({ id }: { id: string }) {
  const change = useQuery({
    queryKey: ["change", id],
    queryFn: () => getChange(id),
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "open" ? false : 10_000),
  });
  const data = change.data;
  return (
    <>
      <h1>Katalog değişikliği</h1>
      <ErrorBox error={change.error} />
      {change.isPending && <Loading />}
      {data && (
        <>
          <p>
            <a href={data.url} target="_blank" rel="noreferrer noopener">
              Pull request'i aç
            </a>
          </p>
          <p role="status">
            Durum: <strong>{CHANGE[data.status] ?? data.status}</strong>
          </p>
          <p className="note">
            Bu ekrandan yayın yapılmaz. Deneme çalıştırması pull request üzerinde, CI'da sahte
            araçlarla yapılır; sonucu aşağıdaki denetimlerdedir.
          </p>
          <h2>CI denetimleri</h2>
          {data.checks.length === 0 && <Empty>Henüz denetim sonucu yok.</Empty>}
          <ul>
            {data.checks.map((check) => (
              <li key={check.name}>
                {check.url ? (
                  <a href={check.url} target="_blank" rel="noreferrer noopener">
                    {check.name}
                  </a>
                ) : (
                  check.name
                )}
                :{" "}
                <strong className={`check-${check.status}`}>
                  {CHECK[check.status] ?? check.status}
                </strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
