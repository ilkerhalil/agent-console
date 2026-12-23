/**
 * An md agent as the editor holds it: path -> content. agent.yaml stays the one source of the
 * settings; the form fields read and write it, keeping its comments and order.
 */
import { parseDocument, stringify } from "yaml";
import type { CatalogFile } from "./api/catalog";
import { phraseList } from "./checks";

export type Files = Record<string, string>;

export const NAME = /^[a-z][a-z0-9-]{1,62}$/;

export const manifestPath = (agent: string) => `agents/${agent}/agent.yaml`;
export const promptPath = (agent: string) => `agents/${agent}/prompt.md`;
export const skillPath = (agent: string, skill: string) =>
  `agents/${agent}/skills/${skill}/SKILL.md`;

export const toFiles = (files: CatalogFile[]): Files =>
  Object.fromEntries(files.map((f) => [f.path, f.content]));

/** The fields of agent.yaml the form shows; null when the text is not a YAML mapping. */
export function readManifest(yaml: string): Record<string, unknown> | null {
  const doc = parseDocument(yaml);
  if (doc.errors.length > 0) return null;
  const value: unknown = doc.toJS();
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function setField(yaml: string, key: string, value: unknown): string {
  const doc = parseDocument(yaml);
  doc.set(key, doc.createNode(value));
  return doc.toString();
}

export const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

export function nextVersion(version: string): string {
  return version.replace(/^(\d+\.\d+\.)(\d+)$/, (_, head, patch) => `${head}${Number(patch) + 1}`);
}

/** Only what differs from the catalog is proposed. */
export function changedFiles(before: Files, after: Files): CatalogFile[] {
  return Object.entries(after)
    .filter(([path, content]) => before[path] !== content)
    .map(([path, content]) => ({ path, content }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export const skillTemplate = (skill: string) =>
  `---\nname: ${skill}\ndescription: \n---\n\n# ${skill}\n\n`;

export function newAgent(agent: string, tenant: string): Files {
  return {
    [manifestPath(agent)]: stringify({
      agent,
      version: "0.1.0",
      owner: "",
      tenant,
      purpose: "",
      type: "md",
      engine: "langgraph",
      model: "kurum-ici-llm@2026-09",
      tools: [],
      skills: [],
      risk_level: 0,
      data_scopes: [],
      budget_usd_per_run: 0.05,
      limits: { max_seconds: 120, max_steps: 10 },
      allowed_callers: ["ic-portal", "platform-api"],
      evals: { suite: `${agent}-v1`, min_success_rate: 0.9, must_pass: ["regression-core"] },
      fallback: "insan kuyruğu",
    }),
    [promptPath(agent)]: "",
  };
}

/** The first test of a new agent and its check: CI refuses an agent without them. */
export function firstCase(agent: string, question: string, phrase: string): Files {
  const test = {
    id: "ilk-soru",
    input: { text: question },
    suite: "regression-core",
    tags: ["answer", "synthetic"],
  };
  const checks = {
    defaults: [{ type: "forbidden", pii: true }],
    cases: { [test.id]: [{ type: "fields", values: [{ any: [phrase] }] }] },
  };
  return {
    [`evals/${agent}/cases.jsonl`]: `${JSON.stringify(test)}\n`,
    [`evals/${agent}/checks.yaml`]: stringify(checks),
  };
}

export interface SkillTestDraft {
  tools: string[];
  phrases: string;
  fires: string;
  silent: string;
}

export const NO_SKILL_TEST: SkillTestDraft = { tools: [], phrases: "", fires: "", silent: "" };

/** evals/skills/<skill>.yaml; null while something CI asks for is missing. */
export function skillTest(skill: string, test: SkillTestDraft): Files | null {
  const phrases = phraseList(test.phrases);
  const fires = test.fires.trim();
  const silent = test.silent.trim();
  if (!(test.tools.length || phrases.length) || !fires || !silent) return null;
  return {
    [`evals/skills/${skill}.yaml`]: stringify({
      ...(test.tools.length ? { tools: test.tools } : {}),
      ...(phrases.length ? { phrases } : {}),
      fires: [{ input: { text: fires } }],
      silent: [{ input: { text: silent } }],
    }),
  };
}
