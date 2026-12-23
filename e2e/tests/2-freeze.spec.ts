import { expect, test } from "@playwright/test";
import { api, boxOf, invoke, login, shot, startRun } from "../support";

const ORIGIN = { origin: "http://console:8480" };

test("a viewer sees no buttons and the API refuses the same calls", async ({ page }) => {
  await login(page, "ayse.izleyen", "#/agentlar");
  await expect(page.getByRole("link", { name: "kb-search" })).toBeVisible();
  await shot(page, "06-agents");
  await page.getByRole("link", { name: "kb-search" }).click();
  await expect(page.getByText("Agent çalışabilir durumda")).toBeVisible();
  await expect(page.getByRole("button", { name: "Durdur" })).toHaveCount(0);

  const direct = await api("ayse.izleyen", "/v1/agents/acme/kb-search:freeze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: "x" }),
  });
  expect(direct.status).toBe(403);
  const throughConsole = await page.request.post("/api/v1/agents/acme/kb-search:freeze", {
    headers: ORIGIN,
    data: { reason: "x" },
  });
  expect(throughConsole.status()).toBe(403);
  const unfreeze = await api("deniz.gelistiren", "/v1/agents/acme/kb-search:unfreeze", {
    method: "POST",
  });
  expect(unfreeze.status).toBe(403);
});

test("stop with a reason, count the cut runs, reopen with two people", async ({ browser }) => {
  // The same repo makes the second run wait in the queue.
  const first = await startRun("support-triage", { repo: "r" });
  const second = await startRun("support-triage", { repo: "r" });
  const box = await boxOf(first);

  const developer = await (await browser.newContext()).newPage();
  await login(developer, "deniz.gelistiren", "#/agentlar/support-triage");
  const stop = developer.getByRole("button", { name: "Durdur" });
  await stop.focus();
  await developer.keyboard.press("Enter");
  const dialog = developer.getByRole("dialog");
  await expect(dialog.getByLabel("Neden (zorunlu)")).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Durdur" })).toBeDisabled();
  await developer.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(stop).toBeFocused();
  await stop.click();
  await dialog.getByLabel("Neden (zorunlu)").fill("Yanlış yanıtlar gidiyor");
  await shot(developer, "07-freeze-dialog");

  const pressed = Date.now();
  await dialog.getByRole("button", { name: "Durdur" }).click();
  await expect.poll(async () => (await box.event("message_delta", {})).status).toBe(401);
  const boxRefused = Date.now() - pressed;
  await expect.poll(async () => (await invoke("support-triage")).status).toBe(423);
  console.log(
    `MEASURED press Durdur -> running box refused: ${boxRefused} ms, ` +
      `new run refused (423): ${Date.now() - pressed} ms (upper bounds)`,
  );

  await expect(developer.getByText("Kesilen iş: 2. Sırada kalan iş: 0.")).toBeVisible();
  await expect(developer.getByText("Agent durdurulmuş")).toBeVisible();
  await expect(developer.getByText("Yanlış yanıtlar gidiyor")).toBeVisible();
  await expect(developer.locator("dd").first()).toHaveText("deniz.gelistiren");
  for (const run of [first, second]) {
    const answer = await api("deniz.gelistiren", `/v1/runs/${run}`);
    expect((await answer.json()).status).toBe("frozen");
  }
  await shot(developer, "08-frozen");

  const open = "Açma isteği aç ya da bekleyeni göster";
  await developer.getByRole("button", { name: open }).click();
  await developer.getByLabel("Neden (zorunlu)").fill("Prompt düzeltildi");
  await developer.getByRole("button", { name: "İsteği gönder" }).click();
  await expect(developer.getByText("Bu isteği siz açtınız.")).toBeVisible();
  await expect(developer.getByRole("button", { name: "Onayla ve aç" })).toHaveCount(0);

  const security = await (await browser.newContext()).newPage();
  await login(security, "ece.guvenlik", "#/agentlar/support-triage");
  await security.getByRole("button", { name: open }).click();
  await security.getByLabel("Neden (zorunlu)").fill("Bekleyen isteğe bakıyorum");
  await security.getByRole("button", { name: "İsteği gönder" }).click();
  await expect(security.getByText("İsteyen: deniz.gelistiren")).toBeVisible();
  await shot(security, "09-unfreeze-pending");
  await security.getByRole("button", { name: "Onayla ve aç" }).click();
  await expect(security.getByRole("dialog")).toContainText("deniz.gelistiren istedi");
  await security.getByRole("button", { name: "Aç", exact: true }).click();
  await expect(security.getByText("Agent çalışabilir durumda")).toBeVisible();
  await expect(security.getByText("Son yeniden açma: ece.guvenlik")).toBeVisible();
  expect((await invoke("support-triage")).status).toBe(202);
});

test("the requester cannot approve, and a stale page shows the 409 in words", async ({
  browser,
}) => {
  const one = await (await browser.newContext()).newPage();
  const two = await (await browser.newContext()).newPage();
  await login(one, "ece.guvenlik", "#/agentlar/kb-search");
  await login(two, "firat.guvenlik", "#/agentlar/kb-search");
  await two.getByRole("button", { name: "Durdur" }).click();
  await one.getByRole("button", { name: "Durdur" }).click();
  await one.getByLabel("Neden (zorunlu)").fill("deneme");
  await one.getByRole("dialog").getByRole("button", { name: "Durdur" }).click();
  await expect(one.getByText("Agent durdurulmuş")).toBeVisible();
  await two.getByLabel("Neden (zorunlu)").fill("deneme");
  await two.getByRole("dialog").getByRole("button", { name: "Durdur" }).click();
  await expect(two.getByRole("alert")).toContainText("Agent zaten durdurulmuş.");

  await one.getByRole("button", { name: "Açma isteği aç ya da bekleyeni göster" }).click();
  await one.getByLabel("Neden (zorunlu)").fill("deneme bitti");
  await one.getByRole("button", { name: "İsteği gönder" }).click();
  await expect(one.getByText("Bu isteği siz açtınız.")).toBeVisible();
  await expect(one.getByRole("button", { name: "Onayla ve aç" })).toHaveCount(0);
  const number = (await one.getByText("İstek no").innerText()).match(/İstek no (\d+)/)![1];
  const self = await one.request.post(
    `/api/v1/agents/acme/kb-search:unfreeze?request_id=${number}`,
    { headers: ORIGIN },
  );
  expect(self.status()).toBe(409);
  expect((await self.json()).error.code).toBe("self_approval");
  // A second person reopens it: the later tests run a flow through kb-search.
  const reopened = await two.request.post(
    `/api/v1/agents/acme/kb-search:unfreeze?request_id=${number}`,
    { headers: ORIGIN },
  );
  expect(reopened.ok()).toBe(true);
});
