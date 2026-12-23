import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getRun, listRuns } from "../api/client";
import { ERROR_TYPES, getContent, listFeedback, sendFeedback } from "../api/review";
import type { ErrorType, NewFeedback, RunContent } from "../api/review";
import { visible } from "../approval";
import { Value } from "../Arguments";
import { formatDuration, RUN_LIMIT } from "../logic";
import { buildQueue } from "../review";
import type { QueueItem } from "../review";
import { useSession } from "../session";
import { Empty, ErrorBox, Loading } from "../ui";
import { useNow } from "../useNow";
import { AddToTests } from "./AddToTests";

const SOURCES = { user: "kullanıcı", expert: "uzman", rule: "kural", judge: "yargıç model" };
const TYPE_KEYS = Object.keys(ERROR_TYPES) as ErrorType[];

async function loadQueue(): Promise<QueueItem[]> {
  const [wrong, labelled, completed, handedOff] = await Promise.all([
    listFeedback({ label: "wrong" }),
    listFeedback({ source: "expert" }),
    listRuns({ status: "completed", limit: RUN_LIMIT }),
    listRuns({ status: "handed_off", limit: RUN_LIMIT }),
  ]);
  return buildQueue(wrong, labelled, [...completed, ...handedOff]);
}

/** Stored messages and tool results may be JSON: shown as named values, never as raw JSON. */
function Stored({ text }: { text: string }) {
  let value: unknown = null;
  try {
    value = JSON.parse(text);
  } catch {
    // plain text
  }
  return typeof value === "object" && value !== null ? (
    <div className="arguments">
      <Value value={value} />
    </div>
  ) : (
    <p className="value">{visible(text)}</p>
  );
}

function Content({ content }: { content: RunContent }) {
  return (
    <>
      <section aria-labelledby="question-title">
        <h2 id="question-title">Soru</h2>
        <Stored text={content.question ?? "Kaydedilmemiş."} />
      </section>
      <section aria-labelledby="sources-title">
        <h2 id="sources-title">Kullanılan bilgi</h2>
        {content.sources.length === 0 && <Empty>Bilgi kaynağı kullanılmamış.</Empty>}
        {content.sources.map((source, i) => (
          <details key={i} open={i === 0}>
            <summary>{visible(source.title)}</summary>
            <Stored text={source.text} />
          </details>
        ))}
      </section>
      <section aria-labelledby="answer-title">
        <h2 id="answer-title">Cevap</h2>
        <Stored text={content.answer ?? "Cevap yok."} />
      </section>
    </>
  );
}

function contentProblem(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 404) return "İçerik yok: bu çalışma için kayıtlı içerik bulunmuyor.";
  if (error.status === 403) return "Yetkin yok: çalışma içeriğini okuma yetkiniz bulunmuyor.";
  return null;
}

/** One run and its verdict. Remounted for every run, so the form always starts empty. */
interface ItemProps {
  item: QueueItem;
  onSaved: () => void;
  onNext: () => void;
}

function Item({ item, onSaved, onNext }: ItemProps) {
  const { has } = useSession();
  // platform-api asks for both roles to turn a run into a test case.
  const mayAddTests = has("expert") && has("content_reader");
  const [label, setLabel] = useState<NewFeedback["label"] | null>(null);
  const [errorType, setErrorType] = useState<ErrorType | "">("");
  const [reason, setReason] = useState("");
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sent = useRef(false);
  const run = useQuery({ queryKey: ["run", item.runId], queryFn: () => getRun(item.runId) });
  const content = useQuery({
    queryKey: ["content", item.runId],
    queryFn: () => getContent(item.runId),
    staleTime: Infinity, // every read is logged
  });
  const save = useMutation({
    mutationFn: (body: NewFeedback) => sendFeedback(item.runId, body),
    onSuccess: (saved) => {
      onSaved();
      if (saved.label !== "wrong" || !mayAddTests) onNext();
    },
    onError: () => (sent.current = false),
  });
  const problem = contentProblem(content.error);
  const complete =
    !save.isSuccess &&
    content.data !== undefined &&
    (label === "correct" || (label === "wrong" && errorType !== "" && reason.trim() !== ""));

  const submit = useCallback(() => {
    if (!complete || sent.current) return;
    sent.current = true;
    save.mutate({
      label: label!,
      source: has("expert") ? "expert" : "user",
      reason: reason.trim() || null,
      ...(label === "wrong" && errorType ? { error_type: errorType } : {}),
    });
  }, [complete, label, errorType, reason, has, save]);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) return submit();
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest("input, textarea, select")) return;
      const key = event.key.toLowerCase();
      if (key === "g") setLabel("correct");
      else if (key === "k") setLabel("wrong");
      else if (key === "a") onNext();
      else if (key === "enter" && !target.closest("button, a, summary")) submit();
      else if (label === "wrong" && TYPE_KEYS[Number(key) - 1]) {
        setErrorType(TYPE_KEYS[Number(key) - 1]!);
        reasonField.current?.focus();
      } else return;
      event.preventDefault();
    }
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [label, submit, onNext]);

  return (
    <article>
      <h2 ref={heading} tabIndex={-1} className="item-title">
        {run.data ? `${run.data.agent} ${run.data.version}` : "Çalışma"}{" "}
        <a href={`#/calismalar/${item.runId}`}>ayrıntı</a>
      </h2>
      {item.marked && (
        <p className="warning">
          <strong>İşaretli</strong> ({SOURCES[item.marked.source]})
          {item.marked.reason && `: ${visible(item.marked.reason)}`}
        </p>
      )}
      <ErrorBox error={run.error} />
      {content.isPending && <Loading />}
      {problem ? (
        <p role="alert" className="warning">
          {problem}
        </p>
      ) : (
        <ErrorBox error={content.error} />
      )}
      {content.data && <Content content={content.data} />}
      {save.data?.label === "wrong" && mayAddTests ? (
        <AddToTests runId={item.runId} onNext={onNext} />
      ) : (
        <form
          className="verdict"
          aria-label="Değerlendirme"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <fieldset disabled={!content.data}>
            <legend>Karar</legend>
            <label className="choice">
              <input
                type="radio"
                name="label"
                checked={label === "correct"}
                onChange={() => setLabel("correct")}
              />
              Geçti <kbd>G</kbd>
            </label>
            <label className="choice">
              <input
                type="radio"
                name="label"
                checked={label === "wrong"}
                onChange={() => setLabel("wrong")}
              />
              Kaldı <kbd>K</kbd>
            </label>
          </fieldset>
          {label === "wrong" && (
            <label>
              Hata türü (zorunlu, 1–{TYPE_KEYS.length})
              <select value={errorType} onChange={(e) => setErrorType(e.target.value as ErrorType)}>
                <option value="">Seçin</option>
                {TYPE_KEYS.map((type, i) => (
                  <option key={type} value={type}>
                    {i + 1}. {ERROR_TYPES[type]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Kısa neden{label === "wrong" ? " (zorunlu)" : ""}
            <textarea
              ref={reasonField}
              rows={2}
              maxLength={500}
              value={reason}
              disabled={!content.data}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <ErrorBox error={save.error} />
          <div className="actions start">
            <button type="submit" className="primary" disabled={!complete || save.isPending}>
              Kaydet
            </button>
            <button type="button" onClick={onNext}>
              Atla <kbd>A</kbd>
            </button>
          </div>
          <p className="note">
            Kaydet: <kbd>Enter</kbd>, yazı alanındayken <kbd>Ctrl</kbd>+<kbd>Enter</kbd>. Yazı
            alanından çıkmak için <kbd>Tab</kbd>.
          </p>
        </form>
      )}
    </article>
  );
}

export function ReviewPage() {
  const [position, setPosition] = useState({ index: 0, saved: 0 });
  const [started] = useState(Date.now);
  const now = useNow();
  const queue = useQuery({
    queryKey: ["review-queue"],
    queryFn: loadQueue,
    // A new random order in the middle of a session would lose the reviewer's place.
    staleTime: Infinity,
    gcTime: 0,
  });
  const saved = useCallback(() => setPosition((old) => ({ ...old, saved: old.saved + 1 })), []);
  const next = useCallback(() => setPosition((old) => ({ ...old, index: old.index + 1 })), []);
  const item = queue.data?.[position.index];

  return (
    <>
      <h1>İnceleme</h1>
      <ErrorBox error={queue.error} />
      {queue.isPending && <Loading />}
      {queue.data && (
        <p className="note">
          <span role="status">
            {item ? `${position.index + 1} / ${queue.data.length}` : "Kuyruk bitti"} · Bu oturumda{" "}
            {position.saved} etiket
          </span>
          {position.saved > 0 && now - started >= 1000 && `, ${formatDuration(now - started)}`}
        </p>
      )}
      {queue.data && !item && <Empty>İncelenecek çalışma kalmadı.</Empty>}
      {item && <Item key={item.runId} item={item} onSaved={saved} onNext={next} />}
    </>
  );
}
