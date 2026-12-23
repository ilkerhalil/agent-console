import { useQuery } from "@tanstack/react-query";
import { APPROVAL_LIMIT, listPendingApprovals } from "../api/approvals";
import { listWaitingFlows } from "../api/flows";
import { timeLeft, visible } from "../approval";
import { formatTime } from "../logic";
import { Empty, ErrorBox, Loading, Requester, Tainted } from "../ui";
import { useNow } from "../useNow";

/** Flow steps that wait for a person; approvals of single tool calls are listed above them. */
function WaitingFlows() {
  const flows = useQuery({
    queryKey: ["flows"],
    queryFn: listWaitingFlows,
    refetchInterval: 5000,
  });
  return (
    <section aria-labelledby="flows-title">
      <h2 id="flows-title">Kişi bekleyen akışlar</h2>
      <ErrorBox error={flows.error} />
      {flows.data?.length === 0 && <Empty>Bekleyen akış adımı yok.</Empty>}
      <ul>
        {flows.data?.map((flow) => (
          <li key={flow.flow_run_id}>
            <a href={`#/akislar/${flow.flow_run_id}`}>{flow.flow}</a>, başlangıç{" "}
            {formatTime(flow.created_at)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ApprovalsPage() {
  const now = useNow();
  const approvals = useQuery({
    queryKey: ["approvals"],
    queryFn: listPendingApprovals,
    refetchInterval: 5000,
  });
  const rows = approvals.data?.toSorted(
    (a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at),
  );
  return (
    <>
      <h1>Onay kutusu</h1>
      <p className="note">
        Her işlem tek tek açılıp onaylanır. Süresi en yakın olan en üstte.
      </p>
      <ErrorBox error={approvals.error} />
      {approvals.isPending && <Loading />}
      {rows?.length === APPROVAL_LIMIT && (
        <p className="note">Yalnız en yeni {APPROVAL_LIMIT} bekleyen onay gösteriliyor.</p>
      )}
      {rows?.length === 0 && <Empty>Bekleyen onay yok.</Empty>}
      {rows && rows.length > 0 && (
        <div className="scroll" tabIndex={0} role="region" aria-label="Bekleyen onaylar">
          <table>
            <thead>
              <tr>
                <th>İşlem</th>
                <th>Araç</th>
                <th>Agent</th>
                <th>Kimin adına</th>
                <th>Kalan süre</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.approval_id}>
                  <td>
                    <a href={`#/onaylar/${a.approval_id}`}>{visible(a.summary)}</a>
                    {a.tainted && <Tainted />}
                  </td>
                  <td>{a.tool}</td>
                  <td>{a.agent}</td>
                  <td>
                    <Requester approval={a} />
                  </td>
                  <td className="nowrap">{timeLeft(a.expires_at, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <WaitingFlows />
    </>
  );
}
