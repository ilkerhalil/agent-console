/** CON-05, CON-06 and the run list against the real platform-api. */
import { expect, test } from "@playwright/test";
import { api, boxOf, login, shot, startRun } from "../support";

/** The fake content store answers 404 while this is on. */
const contentMissing = (missing: boolean) =>
  fetch("http://fakes:9004/_test/content", { method: "POST", body: JSON.stringify({ missing }) });

async function finishedRun(agent: string, cost: number): Promise<string> {
  const runId = await startRun(agent);
  await (await boxOf(runId)).result({ status: "completed", result: "tamam", cost_usd: cost });
  return runId;
}

const feedbackOf = async (runId: string) =>
  (
    (await (await api("hakan.uzman", "/v1/feedback?limit=1000")).json()) as {
      run_id: string;
      source: string;
    }[]
  ).filter((f) => f.run_id === runId);

test("an expert labels with the keyboard, marked runs first", async ({ page }) => {
  const marked = await finishedRun("hostile-agent", 0.01);
  await finishedRun("hostile-agent", 0.01);
  const complaint = await api("deniz.gelistiren", `/v1/runs/${marked}/feedback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ label: "wrong", source: "user", reason: "Eski faiz oranını söyledi" }),
  });
  expect(complaint.status).toBe(201);

  await login(page, "hakan.uzman", "#/inceleme");
  await expect(page.getByText("İşaretli (kullanıcı): Eski faiz oranını söyledi")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Soru" })).toBeVisible();
  await expect(page.getByText(/^1 \/ \d+/)).toBeVisible();
  await shot(page, "20-review");

  await page.keyboard.press("k");
  await expect(page.getByRole("button", { name: "Kaydet" })).toBeDisabled();
  await page.keyboard.press("3");
  await expect(page.getByLabel("Kısa neden")).toBeFocused();
  await page.keyboard.type("g k a 1: kaynak eski");
  await shot(page, "21-review-fail");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Etiket kaydedildi.")).toBeVisible();
  expect(await feedbackOf(marked)).toContainEqual(
    expect.objectContaining({
      label: "wrong",
      source: "expert",
      error_type: "wrong_source",
      reason: "g k a 1: kaynak eski",
    }),
  );

  // After "wrong" the run can become a test case.
  await expect(page.getByRole("button", { name: "Sonraki" })).toBeVisible();
  await page.getByRole("button", { name: "Sonraki" }).click();
  await expect(page.getByText(/^2 \/ \d+/)).toBeVisible();
  const link = await page.getByRole("link", { name: "ayrıntı" }).getAttribute("href");
  await expect(page.getByRole("heading", { name: "Soru" })).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^3 \/ \d+|^Kuyruk bitti/)).toBeVisible();
  await expect(page.getByText("Bu oturumda 2 etiket")).toBeVisible();
  expect(await feedbackOf(link!.split("/").at(-1)!)).toContainEqual(
    expect.objectContaining({ label: "correct", source: "expert", reason: null }),
  );

  // What an expert has labelled does not come back.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Soru" })).toBeVisible();
  await expect(page.getByText("İşaretli")).toHaveCount(0);
});

for (const [user, missing, words, name] of [
  ["gul.onaylayan", false, "Yetkin yok:", "22-review-forbidden"],
  ["hakan.uzman", true, "İçerik yok:", "24-review-no-content"],
] as const) {
  test(`${words} is said in words, and nothing can be labelled`, async ({ page }) => {
    await finishedRun("hostile-agent", 0.01);
    await contentMissing(missing);
    await login(page, user, "#/inceleme");
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByRole("radio", { name: /Geçti/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Kaydet" })).toBeDisabled();
    await shot(page, name);
    await page.keyboard.press("a");
    await expect(page.getByText(/^2 \/ \d+|^Kuyruk bitti/)).toBeVisible();
    await contentMissing(false);
  });
}

test("the three most expensive agents and their owners are on one screen", async ({ page }) => {
  await finishedRun("support-triage", 300);
  await finishedRun("hostile-agent", 200);
  await finishedRun("support-triage", 200);
  await login(page, "gul.onaylayan", "#/filo");
  const top = page.getByRole("region", { name: /En pahalı/ }).getByRole("listitem");
  await expect(top.nth(0)).toHaveText(/^support-triage: 500\.\d\d USD, sahibi platform-team$/);
  await expect(top.nth(1)).toHaveText(/^hostile-agent: 200\.\d\d USD, sahibi destek-ekibi$/);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("support-triage");
  await expect(rows.filter({ hasText: "support-triage" })).toContainText("Ekip bütçesi aşıldı");
  await expect(rows.filter({ hasText: "support-triage" })).toContainText("150.00 USD / 100.00 USD");
  await expect(rows.filter({ hasText: "hostile-agent" })).not.toContainText("aşıldı");
  await page.getByRole("button", { name: "Agent", exact: true }).click();
  await expect(rows.first()).toContainText("hostile-agent");
  await shot(page, "23-fleet");
});

test("the run list pages through everything the server filters", async ({ page }) => {
  for (let i = 0; i < 51; i++) await startRun("hostile-agent");
  await login(page, "deniz.gelistiren");
  await page.getByLabel("Agent").fill("hostile-agent");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(50);
  await page.getByRole("button", { name: "Daha eski çalışmalar" }).click();
  await expect.poll(() => rows.count()).toBeGreaterThan(50);
  await page.getByLabel("Sürüm").fill("9.9.9");
  await expect(page.getByText("Bu süzgeçlere uyan çalışma yok.")).toBeVisible();
});

test("narrow and keyboard: no page scrolls sideways, focus is visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await login(page, "hakan.uzman", "#/filo");
  const pages = [
    ["#/filo", "30-narrow-fleet"],
    ["#/inceleme", "33-narrow-review"],
    ["#/calismalar", "34-narrow-runs"],
  ] as const;
  for (const [hash, name] of pages) {
    await page.goto(`/${hash}`);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByText("Yükleniyor…")).toHaveCount(0);
    await shot(page, name);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect.soft(overflow, name).toBeLessThanOrEqual(0);
    await page.keyboard.press("Tab");
    const outline = await page.evaluate(
      () => getComputedStyle(document.activeElement!).outlineStyle,
    );
    expect(outline, name).toBe("solid");
  }
});
