/** What people and the box do outside the browser, against the real platform-api. */
import { createHash, randomUUID } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export const API = "http://api:8401";

export async function login(page: Page, user: string, hash = "") {
  await page.goto(`/${hash}`);
  await page.getByRole("link", { name: "Kurum girişi" }).click();
  await page.getByRole("link", { name: user }).click();
  await expect(page.getByRole("button", { name: "Çıkış" })).toBeVisible();
}

/** An access token for calling platform-api directly, got the same way the console gets one. */
export async function tokenFor(user: string): Promise<string> {
  const redirect = "http://console:8480/auth/callback";
  const verifier = randomUUID() + randomUUID();
  const authorize = new URL("http://fakes:9000/authorize");
  authorize.search = new URLSearchParams({
    user,
    client_id: "agent-console",
    redirect_uri: redirect,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  const back = await fetch(authorize, { redirect: "manual" });
  const code = new URL(back.headers.get("location")!).searchParams.get("code")!;
  const answer = await fetch("http://fakes:9000/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: "agent-console",
      redirect_uri: redirect,
      code,
      code_verifier: verifier,
    }),
  });
  return ((await answer.json()) as { access_token: string }).access_token;
}

export async function api(user: string, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${await tokenFor(user)}`);
  return fetch(API + path, { ...init, headers });
}

export function invoke(
  agent: string,
  input: object = {},
  user = "deniz.gelistiren",
): Promise<Response> {
  return api(user, `/v1/agents/acme/${agent}/runs`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": randomUUID() },
    body: JSON.stringify({ input }),
  });
}

export async function startRun(agent: string, input: object = {}, user?: string): Promise<string> {
  const answer = await invoke(agent, input, user);
  expect(answer.status).toBe(202);
  return ((await answer.json()) as { run_id: string }).run_id;
}

/** The box the worker asked runtime-controller for, speaking with its run_token. */
export async function boxOf(runId: string) {
  let token = "";
  await expect
    .poll(async () => {
      const answer = await fetch(`http://fakes:9002/_test/v1/boxes/${runId}`);
      token = answer.ok ? ((await answer.json()) as { run_token: string }).run_token : "";
      return token;
    })
    .not.toBe("");
  const post = (path: string, body: object) =>
    fetch(`${API}/v1/runs/${runId}${path.startsWith(":") ? "" : "/"}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return {
    event: (type: string, data: object) =>
      post("events", { events: [{ type, ts: new Date().toISOString(), data }] }),
    result: (body: object) => post("result", body),
    suspend: (approvals: object[]) => post(":suspend", { approvals }),
  };
}

export async function restartApi(): Promise<void> {
  const flag = "/work/e2e/.tmp/restart-api";
  writeFileSync(flag, "");
  await expect.poll(() => existsSync(flag), { timeout: 60_000 }).toBe(false);
  await expect
    .poll(() => fetch(`${API}/healthz`).then((r) => r.status, () => 0), { timeout: 30_000 })
    .toBe(200);
}

export const shot = (page: Page, name: string) =>
  page.screenshot({ path: `/results/screenshots/${name}.png`, fullPage: true });
