import { describe, expect, it } from "vitest";
import { leaves, pathKey, rewrite, unchanged } from "../src/testcase";

const state = { statement: { debt: 12450, currency: "TRY", holder: "Ayşe Kaya" }, kb: ["kural"] };

describe("test case draft", () => {
  it("rewrites texts and numbers and keeps the shape", () => {
    const edits = {
      [pathKey(["statement", "debt"])]: "900",
      [pathKey(["kb", 0])]: "uydurma",
    };
    expect(rewrite(state, edits)).toEqual({
      statement: { debt: 900, currency: "TRY", holder: "Ayşe Kaya" },
      kb: ["uydurma"],
    });
    expect(leaves(state).map((l) => l.path.join("."))).toEqual([
      "statement.debt",
      "statement.currency",
      "statement.holder",
      "kb.0",
    ]);
  });

  it("marks what is still the original, strongest where the API would refuse it", () => {
    const [debt, currency, holder] = leaves(state);
    expect(unchanged(debt!, undefined, "state")).toBe("same");
    expect(unchanged(currency!, undefined, "state")).toBe("same");
    expect(unchanged(holder!, undefined, "state")).toBe("must");
    expect(unchanged(holder!, "Ayşe Kaya", "state")).toBe("must");
    expect(unchanged(holder!, "Deniz Uydurma", "state")).toBeNull();
    expect(unchanged(currency!, undefined, "input")).toBe("must");
  });
});
