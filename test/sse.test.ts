import { describe, expect, it } from "vitest";
import { followEvents, sseParser } from "../src/api/sse";
import type { StreamState } from "../src/api/sse";

const event = (seq: number, type: string, data: object = {}) =>
  `id: ${seq}\ndata: ${JSON.stringify({ run_id: "r", seq, type, ts: "2030-01-01T00:00:00Z", data })}\n\n`;
const DONE = event(9, "status", { status: "completed" });

/** A response whose body sends the chunks and then ends, breaks or stays silent. */
function answer(chunks: string[], end: "close" | "break" | "hang", signal?: AbortSignal | null) {
  let next = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[next++];
        if (chunk !== undefined) return controller.enqueue(new TextEncoder().encode(chunk));
        if (end === "close") return controller.close();
        if (end === "break") return controller.error(new Error("connection reset"));
        signal?.addEventListener("abort", () => controller.error(new Error("aborted")));
        return new Promise(() => {});
      },
    }),
  );
}

async function follow(replies: ((signal?: AbortSignal | null) => Response)[], silenceMs = 5000) {
  const sent: string[] = [];
  const seen: number[] = [];
  const states: StreamState[] = [];
  await followEvents("run_1", {
    signal: new AbortController().signal,
    retryMs: 1,
    silenceMs,
    onEvent: (e) => seen.push(e.seq),
    onState: (s) => states.push(s),
    fetch: async (_url, init) => {
      sent.push(new Headers(init?.headers).get("last-event-id")!);
      const reply = replies.shift();
      if (!reply) throw new Error("server is down");
      return reply(init?.signal);
    },
  });
  return { sent, seen, states };
}

describe("sseParser", () => {
  it("joins messages split over chunks and skips comments", () => {
    const data: string[] = [];
    const feed = sseParser((d) => data.push(d));
    feed(": keepalive\n\nid: 1\nda");
    feed("ta: {}\r\n\r\ndata: a\ndata: b");
    expect(data).toEqual(["{}"]);
    feed("\n\n");
    expect(data).toEqual(["{}", "a\nb"]);
  });
});

describe("followEvents", () => {
  it("resumes with Last-Event-ID after a cut stream and a restarting server", async () => {
    const result = await follow([
      () => answer([event(1, "status", { status: "running" }), event(2, "step_started")], "break"),
      () => new Response("", { status: 503 }),
      () => answer([event(2, "step_started"), event(3, "step_finished")], "close"),
      () => answer([DONE], "close"),
    ]);
    expect(result.sent).toEqual(["0", "2", "2", "3"]);
    expect(result.seen).toEqual([1, 2, 3, 9]);
    expect(result.states.at(-1)).toBe("done");
    expect(result.states).toContain("reconnecting");
  });

  it("reconnects when a connection goes silent", async () => {
    const result = await follow(
      [(signal) => answer([event(1, "step_started")], "hang", signal), () => answer([DONE], "close")],
      50,
    );
    expect(result.sent).toEqual(["0", "1"]);
  });

  it("stops when the session is gone or the run is not visible", async () => {
    const lost = await follow([() => new Response("", { status: 401 })]);
    expect(lost.states.at(-1)).toBe("unauthorized");
    const hidden = await follow([() => new Response("", { status: 404 })]);
    expect(hidden.states.at(-1)).toBe("failed");
    expect(hidden.sent).toEqual(["0"]);
  });
});
