import { describe, expect, it } from "vitest";
import { argsDigest, findChanges, hasHidden, isUnifiedDiff, timeLeft, visible } from "../src/approval";

describe("argsDigest", () => {
  // The expected values were computed by platform_contracts.args_digest (Python, rfc8785).
  it("equals the platform's digest", () => {
    expect(argsDigest("card.create_installment", { installments: 6, amount: 12500.5 })).toBe(
      "sha256:644c39dbc2a7a3462e79289c105de01bfdc48075aa8820fd8ddd2cf193dc9296",
    );
    expect(argsDigest("card.set_limit", {
      limit_before: 10000,
      limit_after: 25000,
      reason: "Müşteri talebi",
    })).toBe("sha256:52708068c64540b57684d653f6068364220246f0a0d988f3eb3406a4a83a24cd");
  });

  it("changes with the tool and with any value", () => {
    const base = argsDigest("a.b", { n: 1 });
    expect(argsDigest("a.c", { n: 1 })).not.toBe(base);
    expect(argsDigest("a.b", { n: "1" })).not.toBe(base);
  });
});

describe("what the approver sees", () => {
  it("writes out characters that would not show", () => {
    expect(visible("ödeme\u202Etxt\u200B\r\n\tson")).toBe("ödeme⟨U+202E⟩txt⟨U+200B⟩⟨U+000D⟩\n\tson");
    expect(hasHidden({ a: ["x\u200B"] })).toBe(true);
    expect(hasHidden({ ["k\u2066"]: 1 })).toBe(true);
    expect(hasHidden({ a: "iki\nsatır" })).toBe(false);
  });

  it("pairs before and after values at any depth", () => {
    expect(findChanges({ old_limit: 1, new_limit: 2 })).toEqual([
      { name: "limit", before: 1, after: 2 },
    ]);
    expect(findChanges({ card: { limit_before: 1, limit_after: 2 } })).toEqual([
      { name: "card › limit", before: 1, after: 2 },
    ]);
    expect(findChanges({ before: "a", after: "b" })).toEqual([
      { name: "", before: "a", after: "b" },
    ]);
    expect(findChanges({ old_limit: 1, amount: 2 })).toEqual([]);
  });

  it("recognises a unified diff", () => {
    expect(isUnifiedDiff("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n")).toBe(true);
    expect(isUnifiedDiff("--- not a diff, a separator")).toBe(false);
  });

  it("counts the time left", () => {
    const at = "2026-12-23T10:00:00Z";
    const now = Date.parse(at);
    expect(timeLeft(at, now - 45_000)).toBe("45 sn");
    expect(timeLeft(at, now - 125_000)).toBe("2 dk 5 sn");
    expect(timeLeft(at, now - 7_500_000)).toBe("2 sa 5 dk");
    expect(timeLeft(at, now)).toBe("Süresi doldu");
  });
});
