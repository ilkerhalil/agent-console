import { useQuery } from "@tanstack/react-query";
import { listTools } from "../api/catalog";
import { CHECK_KINDS } from "../checks";
import type { CheckKind, CheckRow } from "../checks";
import { ErrorBox } from "../ui";

function Value({ row, onChange }: { row: CheckRow; onChange: (value: string) => void }) {
  const tools = useQuery({ queryKey: ["tools"], queryFn: listTools });
  const props = {
    value: row.value,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  if (row.kind === "tool_called" || row.kind === "tool_not_called") {
    return (
      <>
        <label>
          Araç
          <select {...props}>
            <option value="">Seçin</option>
            {tools.data?.map((tool) => (
              <option key={tool.name}>{tool.name}</option>
            ))}
          </select>
        </label>
        <ErrorBox error={tools.error} />
      </>
    );
  }
  if (row.kind === "any") {
    return (
      <label>
        İfadeler (her satıra bir tane)
        <textarea rows={2} {...props} />
      </label>
    );
  }
  const [label, type] =
    row.kind === "amount"
      ? ["Tutar", "number"]
      : row.kind === "date"
        ? ["Tarih", "date"]
        : ["İfade", "text"];
  return (
    <label>
      {label}
      <input type={type} step={type === "number" ? "any" : undefined} {...props} />
    </label>
  );
}

/** How CI will judge the answer. At least one row. */
export function CheckList({
  rows,
  onChange,
}: {
  rows: CheckRow[];
  onChange: (rows: CheckRow[]) => void;
}) {
  const set = (at: number, row: CheckRow) => onChange(rows.map((r, i) => (i === at ? row : r)));
  return (
    <fieldset className="list">
      <legend>Cevap nasıl denetlensin (en az bir)</legend>
      {rows.map((row, i) => (
        <div key={i} className="filters" role="group" aria-label={`Denetim ${i + 1}`}>
          <label>
            Denetim
            <select
              value={row.kind}
              onChange={(e) => set(i, { kind: e.target.value as CheckKind, value: "" })}
            >
              {Object.entries(CHECK_KINDS).map(([kind, text]) => (
                <option key={kind} value={kind}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <Value row={row} onChange={(value) => set(i, { ...row, value })} />
          {rows.length > 1 && (
            <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
              Kaldır
            </button>
          )}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { kind: "any", value: "" }])}>
        Denetim ekle
      </button>
    </fieldset>
  );
}
