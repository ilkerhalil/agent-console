/**
 * The arguments of a tool call as the approver reads them. Everything on screen comes from the
 * object the digest is computed over; data-type lets the end to end test rebuild it from the page.
 */
import { findChanges, isUnifiedDiff, visible } from "./approval";
import type { Change } from "./approval";
import { Lines } from "./Diff";

function DiffText({ text }: { text: string }) {
  return (
    <span className="value diff" data-type="string">
      {text.split(/(?<=\n)/).map((line, i) => (
        <span key={i} className={/^\+/.test(line) ? "add" : /^-/.test(line) ? "del" : undefined}>
          {visible(line)}
        </span>
      ))}
    </span>
  );
}

export function Value({ value }: { value: unknown }) {
  if (typeof value === "string") {
    if (value === "") return <span className="note" data-type="empty-string">(boş metin)</span>;
    if (isUnifiedDiff(value)) return <DiffText text={value} />;
    return (
      <span className="value" data-type="string">
        {visible(value)}
      </span>
    );
  }
  if (typeof value === "number") return <span data-type="number">{String(value)}</span>;
  if (typeof value === "boolean") {
    return <span data-type="boolean">{value ? "evet" : "hayır"}</span>;
  }
  if (value === null || value === undefined) {
    return <span className="note" data-type="null">(değer yok)</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="note" data-type="array">(boş liste)</span>;
    return (
      <ol data-type="array">
        {value.map((item, i) => (
          <li key={i}>
            <Value value={item} />
          </li>
        ))}
      </ol>
    );
  }
  return <Arguments args={value as Record<string, unknown>} />;
}

export function Arguments({ args }: { args: Record<string, unknown> }) {
  const entries = Object.entries(args);
  if (entries.length === 0) return <span className="note" data-type="object">(girdi yok)</span>;
  return (
    <dl data-type="object">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{visible(key)}</dt>
          <dd>
            <Value value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function OneChange({ change: { name, before, after } }: { change: Change }) {
  const multiline =
    typeof before === "string" &&
    typeof after === "string" &&
    (before.includes("\n") || after.includes("\n"));
  return (
    <figure>
      {name && <figcaption>{visible(name)}</figcaption>}
      {multiline ? (
        <Lines before={before} after={after} />
      ) : (
        <div className="compare">
          <div>
            <h3>Önce</h3>
            <Value value={before} />
          </div>
          <div>
            <h3>Sonra</h3>
            <Value value={after} />
          </div>
        </div>
      )}
    </figure>
  );
}

export function Changes({ args }: { args: Record<string, unknown> }) {
  const changes = findChanges(args);
  if (changes.length === 0) return null;
  return (
    <section aria-labelledby="changes-title">
      <h2 id="changes-title">Önce ve sonra</h2>
      <p className="note">Önceki değer agent'ın bildirdiği değerdir, sistemden okunmadı.</p>
      {changes.map((change, i) => (
        <OneChange key={i} change={change} />
      ))}
    </section>
  );
}
