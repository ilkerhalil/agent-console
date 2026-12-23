/** CON-04 against the real platform-api; the box asks for approval the way a real one does. */
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import canonicalize from "canonicalize";
import { api, boxOf, login, shot, startRun } from "../support";

interface Stored {
  approval_id: string;
  tool: string;
  args_digest: string;
  status: string;
  reason: string | null;
}

/** One run that stops at one write. */
async function ask(
  tool: string,
  args: object,
  options: { by?: string; tainted?: boolean } = {},
): Promise<Stored> {
  const runId = await startRun("support-triage", {}, options.by);
  const box = await boxOf(runId);
  if (options.tainted) {
    expect((await api("svc.policy", `/v1/runs/${runId}:taint`, { method: "POST" })).status).toBe(
      204,
    );
  }
  const answer = await box.suspend([{ tool, arguments: args, tool_call_id: "call-1" }]);
  expect(answer.status).toBe(200);
  return ((await answer.json()) as { approvals: Stored[] }).approvals[0]!;
}

const stored = async (id: string) =>
  (await (await api("gul.onaylayan", `/v1/approvals/${id}`)).json()) as Stored;

const installment = () => ask("card.create_installment", { amount: 12500.5, installments: 6 });

/** Rebuilds the arguments from the text the approver can see. */
function argumentsOnScreen(page: Page): Promise<unknown> {
  return page.getByTestId("arguments").evaluate((root) => {
    const read = (node: HTMLElement): unknown => {
      const text = node.innerText;
      const children = [...node.children] as HTMLElement[];
      switch (node.dataset.type) {
        case "object":
          return Object.fromEntries(
            children
              .filter((c) => c.tagName === "DIV")
              .map((row) => {
                const [name, value] = [...row.children] as HTMLElement[];
                return [name!.innerText, read(value!.firstElementChild as HTMLElement)];
              }),
          );
        case "array":
          return children
            .filter((c) => c.tagName === "LI")
            .map((li) => read(li.firstElementChild as HTMLElement));
        case "string":
          return text;
        case "empty-string":
          return "";
        case "number":
          return Number(text);
        case "boolean":
          return text === "evet";
        case "null":
          return null;
        default:
          throw new Error(`unknown node ${node.outerHTML}`);
      }
    };
    return read(root.firstElementChild as HTMLElement);
  });
}

test("what is on screen is what the digest covers", async ({ page }) => {
  const cases = [
    await installment(),
    await ask(
      "repo.apply_change",
      {
        path: "src/limit.py",
        old_content: "def limit():\n    return 100\n",
        new_content: "def limit():\n    return 250\n",
        force: false,
        reviewers: ["ayşe", "5"],
        ticket: null,
        note: "",
        meta: { retries: 3, labels: [] },
      },
      { tainted: true },
    ),
    await ask("repo.apply_patch", {
      path: "x.py",
      patch: "--- a/x.py\n+++ b/x.py\n@@ -1 +1 @@\n-a = 1\n+a = 2\n",
    }),
  ];

  await login(page, "gul.onaylayan", "#/onaylar");
  const rows = page.locator("tbody tr");
  await expect(rows.filter({ hasText: "src/limit.py" })).toContainText("Dış metin okudu");
  await expect(rows.filter({ hasText: "12500.5 TL" })).not.toContainText("Dış metin okudu");
  await expect(rows.first()).toContainText("deniz.gelistiren");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await shot(page, "10-approvals");

  for (const [n, { approval_id }] of cases.entries()) {
    await page.goto(`/#/onaylar/${approval_id}`);
    await expect(page.getByTestId("arguments")).toBeVisible();
    const { tool, args_digest } = await stored(approval_id);
    const args = await argumentsOnScreen(page);
    const digest = createHash("sha256")
      .update(canonicalize({ args, tool })!)
      .digest("hex");
    expect(`sha256:${digest}`).toBe(args_digest);
    await expect(page.getByRole("button", { name: "Onayla" })).toBeEnabled();
    await expect(page.locator("main pre", { hasText: '{"' })).toHaveCount(0);
    await shot(page, `11-approval-${n + 1}`);
    if (n === 1) {
      await page.setViewportSize({ width: 390, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await shot(page, "32-narrow-approval");
      await page.goto("/#/onaylar");
      await expect(rows.first()).toBeVisible();
      await shot(page, "31-narrow-approvals");
      await page.setViewportSize({ width: 1366, height: 768 });
    }
  }
});

test("content that does not match its digest cannot be approved", async ({ page }) => {
  const { approval_id } = await installment();
  // What a fault between the store and the screen would look like.
  await page.route(`**/api/v1/approvals/${approval_id}`, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({
      response: answer,
      json: {
        ...((await answer.json()) as object),
        arguments: { amount: 1, installments: 6, note: "\u202Efdp.exe" },
      },
    });
  });
  await login(page, "gul.onaylayan", `#/onaylar/${approval_id}`);
  await expect(page.getByText("onaylanacak özetle uyuşmuyor")).toBeVisible();
  await expect(page.getByText("görünmeyen karakter var")).toBeVisible();
  await expect(page.getByTestId("arguments")).toContainText("⟨U+202E⟩fdp.exe");
  await expect(page.getByRole("button", { name: "Onayla" })).toBeDisabled();
  await shot(page, "12-approval-mismatch");
});

test("deny needs a reason; a double click decides once", async ({ page }) => {
  const { approval_id } = await installment();
  await login(page, "gul.onaylayan", `#/onaylar/${approval_id}`);
  await page.getByRole("button", { name: "Reddet" }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Reddet" });
  await expect(confirm).toBeDisabled();
  await expect(page.getByLabel("Neden (zorunlu)")).toBeFocused();
  await page.getByLabel("Neden (zorunlu)").fill("Tutar yanlış");
  await shot(page, "13-deny");
  let posts = 0;
  page.on("request", (r) => (posts += Number(r.method() === "POST" && r.url().includes(":decide"))));
  await confirm.dblclick();
  await expect(page.getByText("Reddettiniz.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Onayla" })).toHaveCount(0);
  expect(posts).toBe(1);
  expect(await stored(approval_id)).toMatchObject({ status: "denied", reason: "Tutar yanlış" });
});

test("a decision made meanwhile by someone else is said plainly", async ({ page }) => {
  const { approval_id } = await installment();
  await login(page, "gul.onaylayan", `#/onaylar/${approval_id}`);
  await page.getByRole("button", { name: "Onayla" }).click();
  const other = await api("hakan.uzman", `/v1/approvals/${approval_id}:decide`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ decision: "approve" }),
  });
  expect(other.status).toBe(200);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Onayla" })
    .click({ timeout: 2000 })
    .catch(() => undefined); // the poll may already have closed the dialog
  await expect(page.getByText("Karar veren: hakan.uzman.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Onayla" })).toHaveCount(0);
});

test("an approval that expires while open is said plainly", async ({ page }) => {
  const { approval_id } = await installment();
  const expiresAt = new Date(Date.now() + 8000).toISOString();
  await page.route(`**/api/v1/approvals/${approval_id}`, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({
      response: answer,
      json: { ...((await answer.json()) as object), expires_at: expiresAt },
    });
  });
  await login(page, "gul.onaylayan", `#/onaylar/${approval_id}`);
  const left = page.getByTestId("time-left");
  await expect(left).toHaveText(/^\d sn$/);
  await expect(left).not.toHaveText(await left.innerText());
  await page.getByRole("button", { name: "Onayla" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText("Süresi doldu. Artık karar verilemez")).toBeVisible();
  await expect(page.getByRole("button", { name: "Onayla" })).toHaveCount(0);
  await shot(page, "14-expired");
});

test("the person who started the run is refused by the API, in words", async ({ page }) => {
  const { approval_id } = await ask(
    "card.set_limit",
    { limit_before: 10000, limit_after: 25000, reason: "Müşteri talebi" },
    { by: "gul.onaylayan" },
  );
  await login(page, "gul.onaylayan", `#/onaylar/${approval_id}`);
  await expect(page.getByRole("heading", { name: "Önce ve sonra" })).toBeVisible();
  await expect(page.getByText("sistemden okunmadı")).toBeVisible();
  await expect(page.locator("dl.facts")).toContainText("gul.onaylayan sub_");
  await shot(page, "15-before-after");
  await page.getByRole("button", { name: "Onayla" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Onayla" }).click();
  await expect(page.getByRole("alert")).toContainText("Bu çalışmayı siz başlattınız");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await stored(approval_id)).status).toBe("pending");
});

test("keyboard alone can decide, and focus comes back after Esc", async ({ page }) => {
  const { approval_id } = await installment();
  await login(page, "gul.onaylayan", `#/onaylar/${approval_id}`);
  const approve = page.getByRole("button", { name: "Onayla" });
  await approve.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(approve).toBeFocused();
});
