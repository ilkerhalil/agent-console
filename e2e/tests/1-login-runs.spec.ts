import { expect, test } from "@playwright/test";
import { api, boxOf, login, restartApi, shot, startRun } from "../support";

test("login keeps tokens out of the browser and URLs", async ({ page, context }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Kurum girişi" })).toBeVisible();
  await shot(page, "01-login");
  expect((await page.request.get("/api/v1/runs")).status()).toBe(401);

  await login(page, "deniz.gelistiren");
  await expect(page.getByRole("heading", { name: "Çalışmalar" })).toBeVisible();
  await expect(page.getByText("Bu süzgeçlere uyan çalışma yok.")).toBeVisible();
  await shot(page, "02-runs-empty");

  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
  );
  expect(stored).toBe('[{},{},""]');
  const cookies = await context.cookies("http://console:8480");
  expect(cookies.map((c) => c.name)).toEqual(["console_session"]);
  expect(cookies[0]).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(cookies[0]!.value).not.toContain("eyJ");
  expect(urls.join(" ")).not.toMatch(/eyJ|access_token|refresh_token/);
});

test("list and detail: filters, live steps, refusal reason, expiry and restart", async ({
  page,
}) => {
  const runId = await startRun("support-triage");
  const other = await startRun("kb-search");
  const box = await boxOf(runId);
  await (await boxOf(other)).result({ status: "completed", result: "tamam", cost_usd: 0.0123 });

  await login(page, "deniz.gelistiren");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "kb-search" })).toContainText("0.0123");
  await expect(rows.filter({ hasText: "kb-search" })).toContainText("çalışan");
  await shot(page, "03-runs");
  await page.getByLabel("Agent").fill("kb-search");
  await expect(rows).toHaveCount(1);
  await page.getByLabel("Agent").fill("");
  await page.getByLabel("Durum").selectOption({ label: "Çalışıyor" });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("support-triage");
  await page.getByLabel("Durum").selectOption("");
  await page.getByLabel("Sürüm").fill("9.9.9");
  await expect(rows).toHaveCount(0);
  await page.getByRole("button", { name: "Temizle" }).click();
  await page.getByLabel("Bitiş tarihi").fill("2020-01-01");
  await expect(rows).toHaveCount(0);
  await page.getByRole("button", { name: "Temizle" }).click();

  await page.locator(`a[href="#/calismalar/${runId}"]`).click();
  await expect(page.getByText("Canlı", { exact: true })).toBeVisible();
  await expect(page.getByText("Henüz adım yok.")).toBeVisible();
  await page.evaluate(() => ((window as { marker?: number }).marker = 1));

  await box.event("step_started", { step: 1, tool: "tickets.read" });
  await expect(rows).toContainText("sürüyor");
  await box.event("step_finished", { step: 1, name: "tickets.read", status: "ok", duration_ms: 40 });
  await box.event("step_started", { step: 2, tool: "tickets.delete" });
  await box.event("step_finished", {
    step: 2,
    name: "tickets.delete",
    status: "denied",
    summary: "Politika reddetti: yazma kapsamı yok (kural r-7)",
  });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("yazma kapsamı yok (kural r-7)");

  // The access token (20 s) expires and the API restarts while the page stays open.
  await page.waitForTimeout(22_000);
  await restartApi();
  await box.event("step_finished", { step: 3, name: "tickets.reply", status: "ok" });
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await shot(page, "04-run-live");

  const link = page.getByRole("link", { name: "Langfuse'da aç" });
  const run = await (await api("deniz.gelistiren", `/v1/runs/${runId}`)).json();
  await expect(link).toHaveAttribute(
    "href",
    `https://langfuse.example.test/trace/${run.trace_id}`,
  );

  await box.result({
    status: "failed",
    error: { code: "approval_required", message: "tickets.delete needs an approval" },
    result: { cevap: "Talep silinemedi" },
  });
  await expect(page.getByText("Akış tamamlandı")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("run-status")).toHaveText("Başarısız");
  await expect(page.getByText("tickets.delete needs an approval")).toBeVisible();
  await expect(page.getByText("Talep silinemedi")).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Çalışmayı iptal et" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as { marker?: number }).marker)).toBe(1);
  await shot(page, "05-run-finished");
});

test("cancel asks first; logout ends the session", async ({ page }) => {
  const runId = await startRun("kb-search");
  await login(page, "deniz.gelistiren", `#/calismalar/${runId}`);
  await page.getByRole("button", { name: "Çalışmayı iptal et" }).click();
  await page.getByRole("button", { name: "İptal et" }).click();
  await expect(page.getByTestId("run-status")).toHaveText("İptal edildi");
  await page.getByRole("button", { name: "Çıkış" }).click();
  await expect(page.getByRole("link", { name: "Kurum girişi" })).toBeVisible();
  expect((await page.request.get("/api/v1/runs")).status()).toBe(401);
});
