import { expect, test } from "@playwright/test";
import { HOSTILE } from "../fakes/platform";
import { boxOf, login, shot, startRun } from "../support";

test("text from agents and docket stays text, and CSP blocks injected script", async ({
  page,
}) => {
  const runId = await startRun("hostile-agent");
  const box = await boxOf(runId);
  await box.event("step_finished", { step: 1, name: HOSTILE.slice(0, 100), summary: HOSTILE });
  await box.result({
    status: "failed",
    result: HOSTILE,
    error: { code: HOSTILE, message: HOSTILE },
  });

  const violations: string[] = [];
  page.on("console", (m) => m.text().includes("Content Security Policy") && violations.push(m.text()));
  await login(page, "deniz.gelistiren", `#/calismalar/${runId}`);
  await expect(page.getByText("Akış tamamlandı")).toBeVisible();
  await expect(page.locator("pre")).toHaveText(HOSTILE);
  await expect(page.locator("tbody tr")).toContainText(HOSTILE);
  await shot(page, "10-hostile-run");
  await page.goto("/#/agentlar/hostile-agent");
  await expect(page.getByText(HOSTILE)).toBeVisible();
  expect(await page.locator("main img, main script").count()).toBe(0);
  expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(violations).toEqual([]);

  // Even if markup were ever injected, the policy would not run it.
  const ran = await page.evaluate(async () => {
    const script = document.createElement("script");
    script.textContent = "window.__pwned = 3";
    document.body.append(script);
    document.body.insertAdjacentHTML("beforeend", '<img src="/x" onerror="window.__pwned = 4">');
    await new Promise((done) => setTimeout(done, 500));
    return (window as { __pwned?: number }).__pwned;
  });
  expect(ran).toBeUndefined();
  expect(violations.length).toBeGreaterThanOrEqual(2);
});

test("403, 423 and 503 from the error body are said in words", async ({ page }) => {
  await login(page, "deniz.gelistiren");
  const cases = [
    [403, "forbidden", "Bu işlem için yetkiniz yok."],
    [423, "agent_frozen", "Agent durdurulmuş."],
    [503, "docket_unavailable", "docket'e ulaşılamıyor"],
  ] as const;
  for (const [status, code, words] of cases) {
    // Injected in the browser: these states cannot all be produced for a read on demand.
    await page.route("**/api/v1/agents?*", (route) =>
      route.fulfill({ status, json: { error: { status, code, message: "from the API" } } }),
    );
    await page.goto("/#/agentlar");
    await page.reload();
    await expect(page.getByRole("alert")).toContainText(words);
    await expect(page.getByRole("alert")).toContainText(`HTTP ${status} · ${code}`);
    await page.unroute("**/api/v1/agents?*");
  }
  await shot(page, "11-error-503");
});
