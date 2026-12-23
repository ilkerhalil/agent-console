/** The draft test case of a run, and what the expert has rewritten of it. */

export type Path = (string | number)[];
export interface Leaf {
  path: Path;
  value: string | number;
}

/** The texts and numbers that can be rewritten, in the order of the draft. */
export function leaves(value: unknown, path: Path = []): Leaf[] {
  if (typeof value === "string" || typeof value === "number") return [{ path, value }];
  if (typeof value !== "object" || value === null) return [];
  const entries = Array.isArray(value) ? [...value.entries()] : Object.entries(value);
  return entries.flatMap(([key, item]) => leaves(item, [...path, key]));
}

export const pathKey = (path: Path): string => JSON.stringify(path);

/** A copy of `value` with the edited leaves; a number stays a number. */
export function rewrite<T>(value: T, edits: Record<string, string>, path: Path = []): T {
  if (typeof value === "string" || typeof value === "number") {
    const edit = edits[pathKey(path)];
    if (edit === undefined) return value;
    return (typeof value === "number" && edit.trim() ? Number(edit) : edit) as T;
  }
  if (typeof value !== "object" || value === null) return value;
  if (Array.isArray(value)) return value.map((v, i) => rewrite(v, edits, [...path, i])) as T;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, rewrite(v, edits, [...path, key])]),
  ) as T;
}

/**
 * "must": a text platform-api refuses while it is the original (the question, and tool texts of
 * four characters or more). "same": unchanged and allowed, such as an amount or a date.
 */
export function unchanged(
  leaf: Leaf,
  edit: string | undefined,
  part: "input" | "state",
): "must" | "same" | null {
  const original = String(leaf.value);
  if (edit !== undefined && edit !== original) return null;
  const shortest = part === "input" ? 1 : 4;
  return /\p{L}/u.test(original) && original.length >= shortest ? "must" : "same";
}
