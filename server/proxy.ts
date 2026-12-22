/** /api/v1/* -> platform-api /v1/*, with the session's token added. */
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sendError } from "./http.ts";
import type { Session } from "./sessions.ts";

const FORWARDED = ["accept", "content-type", "idempotency-key", "last-event-id"];
const MAX_BODY = 64 * 1024;

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return undefined;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export async function proxy(
  apiUrl: URL,
  session: Session,
  req: IncomingMessage,
  url: URL,
  res: ServerResponse,
): Promise<void> {
  // Appended to the origin, not resolved against it: "//host/..." must not pick another host.
  const path = url.pathname.slice("/api".length);
  if (!path.startsWith("/v1/")) return sendError(res, 404, "not_found", "not found");
  const target = new URL(apiUrl.origin + path + url.search);

  const headers: Record<string, string> = { authorization: `Bearer ${session.accessToken}` };
  for (const name of FORWARDED) {
    const value = req.headers[name];
    if (typeof value === "string") headers[name] = value;
  }
  const method = req.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? undefined : await readBody(req);
  if (body === undefined && method !== "GET" && method !== "HEAD") {
    return sendError(res, 413, "body_too_large", "request body is too large");
  }

  const controller = new AbortController();
  const stream = headers.accept === "text/event-stream";
  // A stream does not outlive its token: the client reconnects and the token is refreshed.
  const life = stream ? Math.max(session.expiresAt - Date.now(), 0) : 30_000;
  const timer = setTimeout(() => controller.abort(), life);
  if (stream) session.streams.add(controller);
  res.on("close", () => controller.abort());
  try {
    const answer = await fetch(target, {
      method,
      headers,
      body: body?.length ? new Uint8Array(body) : undefined,
      signal: controller.signal,
      redirect: "manual",
    });
    res.writeHead(answer.status, {
      "Content-Type": answer.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    if (!answer.body) {
      res.end();
      return;
    }
    res.flushHeaders();
    await pipeline(Readable.fromWeb(answer.body as import("node:stream/web").ReadableStream), res);
  } catch {
    if (!res.headersSent && !res.destroyed) {
      sendError(res, 503, "api_unavailable", "platform-api cannot be reached");
    } else {
      res.destroy(); // a cut stream must not look like a finished one
    }
  } finally {
    clearTimeout(timer);
    session.streams.delete(controller);
  }
}
