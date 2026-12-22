import { useQuery } from "@tanstack/react-query";
import { listAgents } from "../api/client";
import { parseAgents } from "../api/docket";
import { Empty, ErrorBox, Loading } from "../ui";

export function AgentsPage() {
  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: async () => parseAgents(await listAgents()),
  });
  return (
    <>
      <h1>Agent'lar</h1>
      <ErrorBox error={agents.error} />
      {agents.isPending && <Loading />}
      {agents.data?.length === 0 && <Empty>Kayıtlı agent yok.</Empty>}
      {agents.data && agents.data.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th>Amaç</th>
              <th>Sahip ekip</th>
              <th>Yayındaki sürüm</th>
            </tr>
          </thead>
          <tbody>
            {agents.data.map((agent) => (
              <tr key={agent.name}>
                <td>
                  <a href={`#/agentlar/${encodeURIComponent(agent.name)}`}>{agent.name}</a>
                </td>
                <td>{agent.purpose}</td>
                <td>{agent.owner_team}</td>
                <td>{agent.active_version ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
