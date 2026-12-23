/** The simple forms of agent-catalog's checks.yaml that an expert can fill in without YAML. */

export const CHECK_KINDS = {
  tool_called: "Araç çağrılmalı",
  tool_not_called: "Araç çağrılmamalı",
  amount: "Cevapta şu tutar geçmeli",
  date: "Cevapta şu tarih geçmeli",
  any: "Cevapta şu ifadelerden biri geçmeli",
  forbidden: "Cevapta şu ifade geçmemeli",
} as const;

export type CheckKind = keyof typeof CHECK_KINDS;
export interface CheckRow {
  kind: CheckKind;
  value: string;
}

export const phraseList = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** null while the row is not filled in. */
export function toCheck({ kind, value }: CheckRow): Record<string, unknown> | null {
  const text = value.trim();
  if (!text) return null;
  switch (kind) {
    case "tool_called":
    case "tool_not_called":
      return { type: kind, tool: text };
    case "amount": {
      const amount = Number(text);
      return Number.isFinite(amount)
        ? { type: "fields", values: [{ amount, tolerance: 0.01 }] }
        : null;
    }
    case "date":
      return { type: "fields", values: [{ date: text }] };
    case "any":
      return { type: "fields", values: [{ any: phraseList(text) }] };
    case "forbidden":
      return { type: "forbidden", phrases: [text] };
  }
}
