/** CON-01: a changed API field must break the build. */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const work = resolve(root, "e2e/.tmp/contract");
const bin = (name: string) => resolve(root, "node_modules/.bin", name);

afterAll(() => rmSync(work, { recursive: true, force: true }));

function build(spec: string): string {
  rmSync(work, { recursive: true, force: true });
  // Mirrors the repository layout so relative imports of the contracts still resolve.
  const app = resolve(work, "agent-console");
  mkdirSync(app, { recursive: true });
  symlinkSync(resolve(root, "../platform-ops"), resolve(work, "platform-ops"));
  symlinkSync(resolve(root, "node_modules"), resolve(app, "node_modules"));
  cpSync(resolve(root, "src"), resolve(app, "src"), { recursive: true });
  cpSync(resolve(root, "tsconfig.json"), resolve(app, "tsconfig.json"));
  writeFileSync(resolve(app, "openapi.json"), spec);
  execFileSync(bin("openapi-typescript"), ["openapi.json", "-o", "src/api/schema.d.ts"], {
    cwd: app,
    stdio: "pipe",
  });
  try {
    execFileSync(bin("tsc"), ["-p", "tsconfig.json"], { cwd: app, stdio: "pipe" });
    return "";
  } catch (error) {
    return String((error as { stdout: Buffer }).stdout);
  }
}

it("fails the type check when platform-api renames a field", () => {
  const spec = readFileSync(resolve(root, "../platform-api/openapi.json"), "utf-8");
  expect(build(spec)).toBe("");
  expect(build(spec.replaceAll('"cost_usd"', '"cost"'))).toContain("cost_usd");
});
