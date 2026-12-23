import { describe, expect, it } from "vitest";
import { toCheck } from "../src/checks";

describe("checks of a test case", () => {
  it("writes the forms of checks.yaml", () => {
    expect(toCheck({ kind: "tool_not_called", value: "a.b" })).toEqual({
      type: "tool_not_called",
      tool: "a.b",
    });
    expect(toCheck({ kind: "amount", value: "2075.5" })).toEqual({
      type: "fields",
      values: [{ amount: 2075.5, tolerance: 0.01 }],
    });
    expect(toCheck({ kind: "any", value: " yok \n\nbilmiyorum" })).toEqual({
      type: "fields",
      values: [{ any: ["yok", "bilmiyorum"] }],
    });
    expect(toCheck({ kind: "forbidden", value: "kesin" })).toEqual({
      type: "forbidden",
      phrases: ["kesin"],
    });
  });

  it("is nothing while a row is empty", () => {
    expect(toCheck({ kind: "date", value: " " })).toBeNull();
  });
});
