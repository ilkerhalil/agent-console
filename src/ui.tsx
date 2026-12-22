import { useId, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ApiError } from "./api/client";
import type { RunStatus } from "./api/client";
import { errorText } from "./logic";
import { STATUS_LABELS } from "./status";

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const api = error instanceof ApiError ? error : null;
  return (
    <div className="error" role="alert">
      <strong>{api ? errorText(api) : "Beklenmeyen bir hata oluştu."}</strong>
      {api && (
        <small>
          HTTP {api.status} · {api.code} · {api.message}
        </small>
      )}
    </div>
  );
}

export const Loading = () => <p role="status">Yükleniyor…</p>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export function Status({ status }: { status: RunStatus }) {
  return <span className={`status status-${status}`}>{STATUS_LABELS[status]}</span>;
}

interface ConfirmProps {
  title: string;
  confirmLabel: string;
  askReason?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
  busy: boolean;
  error: unknown;
  children: ReactNode;
}

/** Native modal dialog: focus stays inside, Esc closes, focus returns to the opening button. */
export function Confirm(props: ConfirmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const id = useId();
  // Layout effect: close() must run while the dialog is still in the page to restore focus.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!props.askReason || reason.trim()) props.onConfirm(reason.trim());
  }

  return (
    <dialog ref={dialog} aria-labelledby={`${id}-title`} onCancel={props.onClose}>
      <form onSubmit={submit}>
        <h2 id={`${id}-title`}>{props.title}</h2>
        {props.children}
        {props.askReason && (
          <label>
            Neden (zorunlu)
            <textarea
              required
              maxLength={500}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              autoFocus
            />
          </label>
        )}
        <ErrorBox error={props.error} />
        <div className="actions">
          <button type="button" onClick={props.onClose}>
            Vazgeç
          </button>
          <button
            type="submit"
            className="danger"
            disabled={props.busy || (props.askReason && !reason.trim())}
          >
            {props.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
