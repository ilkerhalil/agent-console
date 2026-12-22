# agent-console

The screen of the team that writes and runs agents (Turkish UI): run list and detail with live
steps, and emergency stop of an agent with a two-person reopening. It talks only to
[`platform-api`](../platform-api).

```
browser --cookie--> agent-console server --Bearer token--> platform-api
                     serves the build, does OIDC
```

```
src/      React, TanStack Query; src/api/schema.d.ts is generated, never edited
server/   Node: login (authorization code + PKCE), sessions, /api proxy, static files, CSP
e2e/      Playwright against the real platform-api; fakes for OIDC, docket, runtime-controller
```

**Where tokens live.** Only in the server's memory. The browser holds an `HttpOnly`,
`SameSite=Lax` session cookie (`__Host-` and `Secure` on https). Writes are refused unless
`Origin` is the console's own. A restart logs everyone out, and there can be only one replica.
Roles decide which buttons are shown; platform-api decides what is allowed.

## Run

```
docker build --build-context contracts=../platform-ops/contracts -t agent-console .
docker run --env-file <file> -p 8480:8480 agent-console
```

| Variable | Meaning |
|---|---|
| `PUBLIC_URL` | address the browser uses; register `<PUBLIC_URL>/auth/callback` at the provider |
| `PLATFORM_API_URL` | platform-api |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID` | corporate identity provider |
| `OIDC_CLIENT_SECRET` | only for a confidential client |
| `OIDC_SCOPES` | default `openid profile offline_access` |
| `OIDC_ALLOW_HTTP` | `true` allows an http issuer, for local development only |
| `LANGFUSE_TRACE_URL` | optional, for example `https://host/project/<id>/traces/{trace_id}` |
| `PORT` | default 8480 |

The access token must be what platform-api accepts: its audience and the `tenant` and `roles`
claims. There is no way to switch login off.

## Develop

Node 22. `../platform-api` and `../platform-ops` must be checked out next to this repository.

```
npm ci
npm run generate:api   # after platform-api's openapi.json changed; CI fails when it is stale
npm run lint && npm run typecheck && npm test && npm run build
npm run e2e            # Docker and PostgreSQL; drops and creates the database agent_console_e2e
```

For local work, `FAKES_HOST=127.0.0.1 node --experimental-strip-types e2e/fakes/main.ts` starts
the fake provider (`:9000`), docket (`:9001`) and runtime-controller (`:9002`). Point a
platform-api and the built server (`npm start`) at them; `npm run dev` forwards `/api` and `/auth`
to port 8480 (set `PUBLIC_URL` to the Vite address, `http://localhost:5173`).

`e2e/run.sh` reads `E2E_PG` (default `postgres:dev@host.docker.internal:55432`), `E2E_DB` and
`E2E_RESULTS` (screenshots and traces).
