import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  changedFiles,
  newAgent,
  nextVersion,
  readManifest,
  setField,
  skillTest,
  strings,
} from "../src/editor";

const yaml = "# keep me\nagent: a\nversion: 1.2.9 # and me\ntools:\n  - x.y\n";

describe("agent editor", () => {
  it("changes one field and keeps comments and the rest", () => {
    const changed = setField(yaml, "tools", ["x.y", "z.w"]);
    expect(changed).toContain("# keep me");
    expect(changed).toContain("# and me");
    expect(strings(readManifest(changed)!.tools)).toEqual(["x.y", "z.w"]);
  });

  it("does not read broken or non-mapping YAML", () => {
    expect(readManifest("a: [")).toBeNull();
    expect(readManifest("- a")).toBeNull();
  });

  it("raises the patch number", () => {
    expect(nextVersion("1.2.9")).toBe("1.2.10");
  });

  it("proposes only new and changed files", () => {
    expect(changedFiles({ a: "1", b: "2" }, { a: "1", b: "3", c: "" })).toEqual([
      { path: "b", content: "3" },
      { path: "c", content: "" },
    ]);
  });

  it("starts a new agent in the caller's tenant", () => {
    const files = newAgent("yeni", "acme");
    expect(readManifest(files["agents/yeni/agent.yaml"]!)).toMatchObject({
      agent: "yeni",
      tenant: "acme",
      type: "md",
    });
  });

  it("writes the test of a new skill only when it is complete", () => {
    const test = { tools: [], phrases: "özet\n", fires: "Özetle.", silent: "" };
    expect(skillTest("ozet", test)).toBeNull();
    const file = skillTest("ozet", { ...test, silent: "Kapat." })!["evals/skills/ozet.yaml"]!;
    expect(parse(file)).toEqual({
      phrases: ["özet"],
      fires: [{ input: { text: "Özetle." } }],
      silent: [{ input: { text: "Kapat." } }],
    });
  });
});
