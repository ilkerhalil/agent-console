/**
 * What platform-api talks to beyond docket and runtime-controller: the content store, GitHub
 * (only the calls that make a pull request) and LiteLLM's team budgets.
 */
import { body, json, listen } from "./http.ts";

const manifest = `# Destek agent'ı
agent: support-triage
version: 1.2.0
owner: platform-team
tenant: acme
purpose: Destek taleplerini sınıflandırır
type: md
engine: langgraph
model: kurum-ici-llm@2026-09
tools:
  - card.create_installment
skills:
  - triage
risk_level: 2
data_scopes:
  - cards:write
budget_usd_per_run: 0.05
limits:
  max_seconds: 120
  max_steps: 10
allowed_callers: []
evals:
  suite: support-triage-v1
  min_success_rate: 0.9
  must_pass: [regression-core]
fallback: insan kuyruğu
`;

const CATALOG: Record<string, string> = {
  "agents/support-triage/agent.yaml": manifest,
  "agents/support-triage/prompt.md": "Gelen talebi sınıflandır.\nKısa yaz.\n",
  "agents/support-triage/skills/triage/SKILL.md":
    "---\nname: triage\ndescription: Sınıflandırma\n---\n\n# triage\n",
  "evals/support-triage/cases.jsonl": '{"id": "ilk", "input": {"text": "merhaba"}}\n',
};

const QUESTION = "Kredi kartı ekstremi taksitlendirebilir miyim?";
const ANSWER = "Evet. Son ödeme tarihine kadar 2 ile 12 taksit arasında taksitlendirebilirsiniz.";
const PARTS: Record<string, unknown[]> = {
  "s1/input": [{ role: "user", content: JSON.stringify({ text: QUESTION }) }],
  "s2/arguments": [{ query: "taksit" }],
  "s2/result": [{ results: ["2 ile 12 taksit arasında yapılabilir.", "Nakit avans hariçtir."] }],
  "s3/output": [{ role: "assistant", content: ANSWER }],
};
const STEPS = [
  { step_id: "s1", kind: "model", name: "model", parts: ["input"] },
  { step_id: "s2", kind: "tool", name: "kb.search", parts: ["arguments", "result"] },
  { step_id: "s3", kind: "model", name: "model", parts: ["output"] },
].map((step) => ({ ...step, created_at: "2026-12-01T09:00:00Z" }));

const BUDGETS: Record<string, { max_budget: number; spend: number }> = {
  "platform-team": { max_budget: 120, spend: 150 },
  "destek-ekibi": { max_budget: 600, spend: 20 },
};

export async function startExternals(port: number) {
  const commits = new Map<string, Record<string, string>>();
  const pulls: { title: string; files: Record<string, string>; sha: string }[] = [];
  let missing = false;

  return listen(port, async (req, url, res) => {
    const path = url.pathname;
    const input = req.method === "POST" ? JSON.parse((await body(req)) || "{}") : {};

    if (path === "/_test/content") {
      missing = input.missing;
      return json(res, 200, {});
    }
    if (path === "/_test/pulls") return json(res, 200, pulls);

    const content = /^\/v1\/runs\/[^/]+\/steps(?:\/([^/]+\/[^/]+))?$/.exec(path);
    if (content) {
      const token = (req.headers.authorization ?? "").split(".")[1] ?? "";
      const claims = JSON.parse(Buffer.from(token, "base64url").toString() || "{}");
      if (!claims.roles?.includes("content_reader")) return json(res, 403, {});
      if (missing) return json(res, 404, {});
      return json(res, 200, content[1] ? { items: PARTS[content[1]] } : { steps: STEPS });
    }

    if (path === "/team/info") {
      const team = BUDGETS[url.searchParams.get("team_id") ?? ""];
      return team ? json(res, 200, { team_info: team }) : json(res, 404, {});
    }

    const git = /^\/repos\/acme\/agent-catalog\/(.+)$/.exec(path)?.[1] ?? "";
    if (git === "git/ref/heads/main") return json(res, 200, { object: { sha: "main" } });
    if (git === "git/trees/main") {
      const tree = Object.keys(CATALOG).map((file) => ({
        path: file,
        mode: "100644",
        sha: Buffer.from(file).toString("hex"),
      }));
      return json(res, 200, { tree, truncated: false });
    }
    if (git.startsWith("git/blobs/")) {
      const file = Buffer.from(git.slice("git/blobs/".length), "hex").toString();
      return json(res, 200, { content: Buffer.from(CATALOG[file]!).toString("base64") });
    }
    if (git === "git/trees") {
      const sha = `tree-${commits.size + 1}`;
      const files = input.tree.map((f: { path: string; content: string }) => [f.path, f.content]);
      commits.set(sha, Object.fromEntries(files));
      return json(res, 201, { sha });
    }
    if (git === "git/commits") return json(res, 201, { sha: input.tree });
    if (git === "git/refs") {
      commits.set(input.ref.replace("refs/heads/", ""), commits.get(input.sha)!);
      return json(res, 201, {});
    }
    if (git === "pulls") {
      pulls.push({ title: input.title, files: commits.get(input.head)!, sha: input.head });
      const number = pulls.length;
      const html_url = `https://github.example.test/acme/agent-catalog/pull/${number}`;
      return json(res, 201, { number, html_url });
    }
    if (/^pulls\/\d+$/.test(git)) {
      const pull = pulls[Number(git.slice("pulls/".length)) - 1]!;
      return json(res, 200, { state: "open", merged: false, head: { sha: pull.sha } });
    }
    if (git.endsWith("/check-runs")) {
      const check = (name: string, conclusion: string | null) => ({
        name,
        status: conclusion ? "completed" : "in_progress",
        conclusion,
        html_url: "https://github.example.test/checks/1",
      });
      return json(res, 200, {
        check_runs: [check("validate", "success"), check("eval (sahte araçlar)", null)],
      });
    }
    return json(res, 404, { error: "not_found" });
  });
}
