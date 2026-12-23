/** CON-07, "Teste ekle", version comparison and waiting flows against the real platform-api. */
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { api, boxOf, login, shot, startRun } from "../support";

interface Pull {
  title: string;
  files: Record<string, string>;
}

const pulls = async () =>
  (await (await fetch("http://fakes:9004/_test/pulls")).json()) as Pull[];

const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

test("an md agent is changed, the difference is shown, saving opens a pull request", async ({
  page,
}) => {
  await login(page, "deniz.gelistiren", "#/agentlar/support-triage");
  await page.getByRole("link", { name: "Düzenle" }).click();
  await expect(page.getByLabel("Sürüm (yayındaki: 1.2.0)")).toHaveValue("1.2.1");
  await page.getByLabel("Talimat (prompt.md)").fill("Gelen talebi sınıflandır.\nÇok kısa yaz.\n");
  await page.getByRole("checkbox", { name: /repo\.apply_patch/ }).check();
  await shot(page, "40-editor");
  const before = (await pulls()).length;
  await page.getByRole("button", { name: "Farkı göster" }).click();
  const diff = page.getByRole("region", { name: "Kaydedilecek fark" });
  await expect(diff).toContainText("- Kısa yaz.");
  await expect(diff).toContainText("+ Çok kısa yaz.");
  await expect(diff).toContainText("+   - repo.apply_patch");
  await expect(diff).toContainText("Buradan hiçbir şey yayınlanmaz");
  expect(await pulls()).toHaveLength(before); // nothing is sent before "Kaydet"
  await shot(page, "41-editor-diff");
  await diff.getByRole("button", { name: "Kaydet" }).dblclick();

  await expect(page.getByRole("heading", { name: "Katalog değişikliği" })).toBeVisible();
  await expect(page.getByText("Açık, inceleme bekliyor")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "validate" })).toContainText("geçti");
  await expect(page.getByRole("listitem").filter({ hasText: "eval" })).toContainText("çalışıyor");
  await expect(page.getByText("Bu ekrandan yayın yapılmaz.")).toBeVisible();
  await shot(page, "42-change");
  const made = (await pulls()).slice(before);
  expect(made).toHaveLength(1);
  expect(Object.keys(made[0]!.files).sort()).toEqual([
    "agents/support-triage/agent.yaml",
    "agents/support-triage/prompt.md",
  ]);
  const yaml = made[0]!.files["agents/support-triage/agent.yaml"]!;
  expect(yaml).toContain("# Destek agent'ı"); // comments survive the form
  expect(yaml).toContain("version: 1.2.1");
});

test("a new agent is written from the screen", async ({ page }) => {
  await login(page, "deniz.gelistiren", "#/agentlar");
  await page.getByRole("link", { name: "Yeni agent yaz" }).click();
  await page.getByLabel(/Agent adı/).fill("ekstre-ozeti");
  await page.getByRole("button", { name: "Devam" }).click();
  await page.getByLabel("Amaç").fill("Kart ekstresini sade dille özetler");
  await page.getByLabel("Sahip ekip").fill("kart-ekibi");
  await page.getByLabel("Talimat (prompt.md)").fill("Ekstreyi üç cümlede özetle.");
  await page.getByLabel("Yeni beceri adı").fill("ozet");
  await page.getByRole("button", { name: "Beceri ekle" }).click();
  await page.getByRole("textbox", { name: "Örnek soru", exact: true }).fill("Bu ay borcum ne?");
  await page.getByLabel("Cevapta mutlaka geçmesi gereken ifade").fill("dönem borcu");
  // Not before the new skill has its test.
  await expect(page.getByRole("button", { name: "Farkı göster" })).toBeDisabled();
  const skill = page.getByRole("group", { name: "ozet becerisinin testi" });
  await skill.getByLabel(/ifadeler/).fill("özet");
  await skill.getByLabel(/çalıştırması gereken/).fill("Ekstremi özetle.");
  await skill.getByLabel(/çalıştırmaması gereken/).fill("Kartımı kapat.");
  await page.getByRole("button", { name: "Farkı göster" }).click();
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByRole("link", { name: "Pull request'i aç" })).toBeVisible();
  const { files } = (await pulls()).at(-1)!;
  expect(Object.keys(files).sort()).toEqual([
    "agents/ekstre-ozeti/agent.yaml",
    "agents/ekstre-ozeti/prompt.md",
    "agents/ekstre-ozeti/skills/ozet/SKILL.md",
    "evals/ekstre-ozeti/cases.jsonl",
    "evals/ekstre-ozeti/checks.yaml",
    "evals/skills/ozet.yaml",
  ]);
  expect(files["agents/ekstre-ozeti/agent.yaml"]).toContain("tenant: acme");
});

test("a wrong answer becomes a test case with the expert's answer", async ({ page }) => {
  const runId = await startRun("support-triage");
  await (await boxOf(runId)).result({ status: "completed", result: "tamam", cost_usd: 0.01 });
  const marked = await api("deniz.gelistiren", `/v1/runs/${runId}/feedback`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": randomUUID() },
    body: JSON.stringify({ label: "wrong", source: "user", reason: "Taksit sayısı yanlış" }),
  });
  expect(marked.status).toBe(201);

  await login(page, "hakan.uzman", "#/inceleme");
  await expect(page.getByText("Taksit sayısı yanlış")).toBeVisible();
  await expect(page.locator("article")).not.toContainText('{"');
  await expect(page.locator("article")).toContainText("Nakit avans hariçtir.");
  await shot(page, "43-review-content");
  await page.keyboard.press("k");
  await page.keyboard.press("1");
  await page.keyboard.type("yanlış sayı");
  await page.keyboard.press("Control+Enter");
  const open = page.getByRole("button", { name: "Teste eklemek için taslağı aç" });
  await expect(open).toBeFocused();
  await page.keyboard.press("Enter");
  const form = page.getByRole("form", { name: "Teste ekle" });
  await expect(form).toContainText("gerçek müşteri bilgisi kalmamalı");
  const submit = form.getByRole("button", { name: "Teste ekle" });
  const question = form.getByLabel(/^text/);
  await expect(question).toHaveValue(/taksitlendirebilir/);
  await expect(form.getByText("Özgün metin: değiştirin")).toHaveCount(3);
  await form.getByLabel("Beklenen cevap").fill("En fazla 12 taksit yapılabilir.");
  await form.getByRole("checkbox").check();
  await form.getByLabel("İfadeler (her satıra bir tane)").fill("12 taksit");
  await expect(submit).toBeDisabled(); // the original question and tool texts are still there
  await question.fill("Borcumu bölebilir miyim?");
  await form.getByLabel(/^kb › 0/).fill("Uydurma kural: on iki parçaya kadar bölünür.");
  await form.getByLabel(/^kb › 1/).fill("Uydurma istisna: hediye kartı hariçtir.");
  await expect(form.getByText("Özgün metin: değiştirin")).toHaveCount(0);
  await form.getByRole("button", { name: "Denetim ekle" }).click();
  const second = form.getByRole("group", { name: "Denetim 2" });
  await second.getByRole("combobox", { name: "Denetim", exact: true }).selectOption("tool_not_called");
  await expect(submit).toBeDisabled(); // a row that is not filled in
  await second.getByRole("combobox", { name: "Araç", exact: true }).selectOption("card.create_installment");
  await shot(page, "44-test-case");
  const before = (await pulls()).length;
  await submit.click();
  await expect(page.getByRole("link", { name: /github\.example\.test/ })).toBeVisible();
  const made = (await pulls()).slice(before);
  expect(made).toHaveLength(1);
  const cases = made[0]!.files["evals/support-triage/cases.jsonl"]!;
  expect(cases).toContain("En fazla 12 taksit yapılabilir.");
  expect(cases).toContain("Borcumu bölebilir miyim?");
  expect(cases).not.toContain("Nakit avans hariçtir.");
  const checks = made[0]!.files["evals/support-triage/checks.yaml"]!;
  expect(checks).toContain('"any": ["12 taksit"]');
  expect(checks).toContain('"tool": "card.create_installment"');
});

test("two versions side by side", async ({ page }) => {
  await login(page, "gul.onaylayan", "#/filo");
  await page
    .locator("tbody tr")
    .filter({ hasText: "support-triage" })
    .getByRole("link", { name: "Karşılaştır" })
    .click();
  await expect(page.getByLabel("Sürüm A")).toHaveValue("1.1.0");
  await expect(page.getByLabel("Sürüm B")).toHaveValue("1.2.0");
  const score = page.getByRole("row", { name: /Son eval puanı/ });
  await expect(score.getByRole("cell")).toHaveText(["%80", "%92"]);
  await shot(page, "45-versions");
  await page.setViewportSize({ width: 390, height: 800 });
  await noSidewaysScroll(page);
});

test("a flow that waits for a person is in the inbox and is decided there", async ({ page }) => {
  const start = async (user: string) => {
    const answer = await api(user, "/v1/flows/acme/talep-cevap/runs", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": randomUUID() },
      body: JSON.stringify({ input: { text: "Kartım çalışmıyor" } }),
    });
    expect(answer.status).toBe(202);
    const { flow_run_id } = (await answer.json()) as { flow_run_id: string };
    let runId = "";
    await expect
      .poll(async () => {
        const flow = (await (await api(user, `/v1/flow-runs/${flow_run_id}`)).json()) as {
          steps: { run_id: string | null }[];
        };
        return (runId = flow.steps[0]?.run_id ?? "");
      })
      .not.toBe("");
    await (await boxOf(runId)).result({
      status: "completed",
      result: { kategori: "kart arızası" },
      cost_usd: 0,
    });
    return flow_run_id;
  };
  const mine = await start("gul.onaylayan");
  const other = await start("deniz.gelistiren");

  await login(page, "gul.onaylayan", "#/onaylar");
  await expect(page.locator(`a[href="#/akislar/${other}"]`)).toBeVisible();
  await shot(page, "46-inbox-flows");
  await page.goto(`/#/akislar/${mine}`);
  await page.getByRole("button", { name: "Onayla" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Onayla" }).click();
  await expect(page.getByRole("alert")).toContainText("Bu akışı siz başlattınız");

  await page.goto(`/#/akislar/${other}`);
  await expect(page.getByRole("heading", { name: /Sınıflandırma doğru mu/ })).toBeVisible();
  await expect(page.locator("main")).toContainText("kart arızası");
  await expect(page.getByRole("link", { name: "Çalışmayı aç" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Reddet" })).toBeDisabled();
  await page.getByLabel("Açıklama (reddederken zorunlu)").fill("Kategori yanlış");
  await shot(page, "47-flow");
  await page.setViewportSize({ width: 390, height: 800 });
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Reddet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reddet" }).dblclick();
  await expect(page.getByRole("status").first()).toContainText("Reddedildi");
  await expect(page.locator("tbody")).toContainText("gul.onaylayan: Kategori yanlış");
  await expect(page.getByRole("button", { name: "Onayla" })).toHaveCount(0);
});
