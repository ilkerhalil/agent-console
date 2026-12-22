import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";

export type Handler = (req: IncomingMessage, url: URL, res: ServerResponse) => unknown;

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export async function body(req: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of req) text += chunk;
  return text;
}

export function listen(port: number, handler: Handler): Promise<Server> {
  const server = createServer((req, res) => {
    Promise.resolve(handler(req, new URL(req.url ?? "/", "http://fake"), res)).catch((error) => {
      console.error(error);
      json(res, 500, { error: "fake_error" });
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
