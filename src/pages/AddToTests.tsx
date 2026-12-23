import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { addTestCase, getTestCaseDraft } from "../api/catalog";
import type { TestCaseDraft } from "../api/catalog";
import { visible } from "../approval";
import { toCheck } from "../checks";
import type { CheckRow } from "../checks";
import { leaves, pathKey, rewrite, unchanged } from "../testcase";
import { ErrorBox } from "../ui";
import { CheckList } from "./CheckList";

const MARKS = { must: "Özgün metin: değiştirin", same: "Değişmedi" };
const PARTS = [
  ["input", "Soru"],
  ["state", "Araç verileri"],
] as const;

/** The expert rewrites the draft with invented values before anything goes to Git. */
function DraftForm({ runId, draft }: { runId: string; draft: TestCaseDraft }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [answer, setAnswer] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [rows, setRows] = useState<CheckRow[]>([{ kind: "any", value: "" }]);
  const checks = rows.map(toCheck);
  const add = useMutation({
    mutationFn: () =>
      addTestCase(
        runId,
        {
          input: rewrite(draft.case.input as Record<string, unknown>, edits, ["input"]),
          state: rewrite(draft.case.state as Record<string, unknown>, edits, ["state"]),
          expected_answer: answer.trim(),
        },
        checks.filter((check) => check !== null),
      ),
  });
  // Keyed by part and path: the two parts may use the same names.
  const fields = PARTS.map(([part, title]) => ({
    part,
    title,
    rows: leaves(draft.case[part]).map((leaf) => {
      const key = pathKey([part, ...leaf.path]);
      return { leaf, key, mark: unchanged(leaf, edits[key], part) };
    }),
  }));
  const left = fields.flatMap((f) => f.rows).filter((row) => row.mark === "must").length;
  const ready = left === 0 && answer.trim() !== "" && !checks.includes(null) && confirmed;

  if (add.data) {
    return (
      <p role="status">
        Test durumu için pull request açıldı:{" "}
        <a href={add.data.url} target="_blank" rel="noreferrer noopener">
          {add.data.url}
        </a>{" "}
        · <a href={`#/degisiklik/${add.data.id}`}>CI sonucu</a>
      </p>
    );
  }
  return (
    <form
      className="verdict"
      aria-label="Teste ekle"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !add.isPending) add.mutate();
      }}
    >
      <p className="warning">
        <strong>Bu metin Git'e yazılacak; gerçek müşteri bilgisi kalmamalı.</strong> Soruyu ve araç
        verilerini uydurma değerlerle yeniden yazın; denetimlere de gerçek bilgi yazmayın.
      </p>
      {draft.notes.length > 0 && (
        <details>
          <summary>Çalışmadan notlar (Git'e yazılmaz)</summary>
          <ul>
            {draft.notes.map((note, i) => (
              <li key={i}>{visible(note)}</li>
            ))}
          </ul>
        </details>
      )}
      {fields.map(({ part, title, rows }) => (
        <fieldset key={part} className="list">
          <legend>{title}</legend>
          {rows.length === 0 && <p className="note">Veri yok.</p>}
          {rows.map(({ leaf, key, mark }) => (
            <label key={key} className={mark ? `mark-${mark}` : undefined}>
              <span>
                {visible(leaf.path.join(" › "))}
                {mark && <span className="flag">{MARKS[mark]}</span>}
              </span>
              <textarea
                rows={String(leaf.value).length > 60 ? 3 : 1}
                value={edits[key] ?? String(leaf.value)}
                onChange={(e) => setEdits((old) => ({ ...old, [key]: e.target.value }))}
              />
            </label>
          ))}
        </fieldset>
      ))}
      <label>
        Beklenen cevap
        <textarea
          rows={4}
          maxLength={4000}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
        />
      </label>
      <CheckList rows={rows} onChange={setRows} />
      <label className="choice">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        Bu testte yalnız uydurma veri var; gerçek müşteri bilgisi yok.
      </label>
      {left > 0 && <p className="note">Hâlâ özgün metin olan alan sayısı: {left}</p>}
      <ErrorBox error={add.error} />
      <div className="actions start">
        <button type="submit" className="primary" disabled={!ready || add.isPending}>
          Teste ekle
        </button>
      </div>
    </form>
  );
}

/** After a "wrong" verdict. The draft holds what a customer wrote and every read is logged. */
export function AddToTests({ runId, onNext }: { runId: string; onNext: () => void }) {
  const load = useMutation({ mutationFn: () => getTestCaseDraft(runId) });
  return (
    <section className="verdict" aria-label="Test durumu">
      <p role="status" className="summary">
        Etiket kaydedildi.
      </p>
      <ErrorBox error={load.error} />
      {load.data && <DraftForm runId={runId} draft={load.data} />}
      <div className="actions start">
        {!load.data && (
          <button
            type="button"
            className="primary"
            autoFocus
            disabled={load.isPending}
            onClick={() => load.mutate()}
          >
            Teste eklemek için taslağı aç
          </button>
        )}
        <button type="button" onClick={onNext}>
          Sonraki
        </button>
      </div>
    </section>
  );
}
