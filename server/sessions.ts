/** Sessions live in this process: tokens never reach the browser; a restart means a new login. */
import { randomBytes } from "node:crypto";

export const SESSION_SECONDS = 8 * 3600;
export const LOGIN_SECONDS = 300;
const MAX_ENTRIES = 10_000;

export interface User {
  sub: string;
  tenant: string;
  roles: string[];
}

export interface Session {
  user: User;
  accessToken: string;
  refreshToken: string | undefined;
  idToken: string | undefined;
  expiresAt: number;
  refreshing: Promise<void> | undefined;
  /** Open event streams, closed at logout. */
  streams: Set<AbortController>;
}

export interface PendingLogin {
  verifier: string;
  state: string;
  nonce: string;
  returnTo: string;
}

export class Store<T> {
  private readonly entries = new Map<string, { value: T; until: number }>();
  private readonly seconds: number;

  constructor(seconds: number) {
    this.seconds = seconds;
  }

  add(value: T): string {
    const now = Date.now();
    // Insertion order is expiry order: drop what expired, then the oldest if still full.
    for (const [id, entry] of this.entries) {
      if (entry.until > now && this.entries.size < MAX_ENTRIES) break;
      this.entries.delete(id);
    }
    const id = randomBytes(32).toString("base64url");
    this.entries.set(id, { value, until: now + this.seconds * 1000 });
    return id;
  }

  get(id: string | undefined): T | undefined {
    const entry = id === undefined ? undefined : this.entries.get(id);
    return entry && entry.until > Date.now() ? entry.value : undefined;
  }

  delete(id: string | undefined): void {
    if (id !== undefined) this.entries.delete(id);
  }
}
