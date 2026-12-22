/**
 * Run events over fetch: the status code is visible (EventSource hides it) and the stream is
 * resumed with Last-Event-ID after a token expiry, a restart or a silent connection.
 */
import type { RunEvent } from "../../../platform-ops/contracts/typescript";
import { isTerminal } from "../status";

export type StreamState = "connecting" | "live" | "reconnecting" | "done" | "unauthorized" | "failed";

export interface FollowOptions {
  onEvent: (event: RunEvent) => void;
  onState: (state: StreamState) => void;
  signal: AbortSignal;
  fetch?: typeof fetch;
  /** platform-api sends a keepalive every 15 s. */
  silenceMs?: number;
  retryMs?: number;
}

/** Feed text chunks in; get the data of each complete message. */
export function sseParser(onData: (data: string) => void): (chunk: string) => void {
  let buffer = "";
  return (chunk) => {
    buffer += chunk;
    const messages = buffer.split(/\r?\n\r?\n/);
    buffer = messages.pop()!;
    for (const message of messages) {
      const data = message
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n");
      if (data) onData(data);
    }
  };
}

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

export async function followEvents(runId: string, options: FollowOptions): Promise<void> {
  const { onEvent, onState, signal, silenceMs = 45_000, retryMs = 1000 } = options;
  const doFetch = options.fetch ?? fetch;
  let last = 0;
  let ended = false;
  let failures = 0;
  onState("connecting");

  while (!signal.aborted) {
    const connection = new AbortController();
    const stop = () => connection.abort();
    signal.addEventListener("abort", stop, { once: true });
    let silence = setTimeout(stop, silenceMs);
    try {
      const response = await doFetch(`/api/v1/runs/${encodeURIComponent(runId)}/events`, {
        headers: { accept: "text/event-stream", "last-event-id": String(last) },
        signal: connection.signal,
      });
      if (response.status === 401) return onState("unauthorized");
      if ([403, 404, 422].includes(response.status)) return onState("failed");
      if (response.ok && response.body) {
        onState("live");
        const feed = sseParser((data) => {
          const event = JSON.parse(data) as RunEvent;
          if (event.seq <= last) return;
          last = event.seq;
          const status = (event.data as { status?: unknown }).status;
          if (event.type === "status" && isTerminal(status)) ended = true;
          onEvent(event);
        });
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(silence);
          silence = setTimeout(stop, silenceMs);
          failures = 0;
          feed(value);
        }
      }
    } catch {
      // Network error or a cut stream: reconnect below.
    } finally {
      clearTimeout(silence);
      signal.removeEventListener("abort", stop);
    }
    if (ended) return onState("done");
    if (signal.aborted) return;
    onState("reconnecting");
    await wait(Math.min(retryMs * 2 ** failures++, 10_000), signal);
  }
}
