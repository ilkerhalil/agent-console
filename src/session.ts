import { createContext, useContext } from "react";

export interface Session {
  user: { sub: string; tenant: string; roles: string[] };
  traceUrl: string | null;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session & { has: (...roles: string[]) => boolean } {
  const session = useContext(SessionContext)!;
  // Hides buttons only: platform-api decides.
  return { ...session, has: (...roles) => roles.some((role) => session.user.roles.includes(role)) };
}
