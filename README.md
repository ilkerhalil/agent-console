# agent-console

The screen of the team that writes and runs agents (Turkish UI): run list and detail with live
steps, emergency stop of an agent with a two-person reopening, the approval inbox, review and
labelling of answers, and the fleet view. It talks only to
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

## Screens

- **Onaylar** (roles `approver`, `security`): one call at a time, no bulk approval. The page
  computes `args_digest` from the arguments it shows and refuses to approve on a mismatch;
  `e2e/tests/4-approvals.spec.ts` rebuilds them from the visible text and compares.
- **İnceleme**: runs labelled wrong first, then the newest answered runs (200 `completed`, 200
  `handed_off`) in random order, without those an expert has labelled. A person with the role `expert` writes
  `source: expert`, others `user`. Keys: `G` pass, `K` fail, `1`-`6` error type, `A` skip,
  `Enter` (in a text field `Ctrl+Enter`) save.
- **Filo**: `GET /v1/fleet`, aggregated by platform-api over all runs of the period; two versions
  of an agent side by side.
- **Onaylar** also lists flow steps that wait for a person.
- **Agent editor** (role `developer`): prompt, skills and tools of an md agent. It only opens a
  pull request; nothing is published from here.
- **Teste ekle** (roles `expert` and `content_reader`): the draft of a wrong run is rewritten with
  invented values before it becomes a pull request.

The browser tests stand in for the content store, GitHub and LiteLLM (`e2e/fakes/externals.ts`).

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
| `TRACE_URL` | optional link to a trace, with `{trace_id}` in it; for Kibana see platform-ops `deploy/elastic/README.md` |
| `PORT` | default 8480 |

The access token must be what platform-api accepts: its audience and the `tenant` and `roles`
claims. There is no way to switch login off.

## Develop

Node 22. `../platform-api`, `../platform-ops` and (for `npm run e2e`) `../agent-catalog` must be checked out
next to this repository.

```
npm ci
npm run generate:api   # after platform-api's openapi.json changed; CI fails when it is stale
npm run lint && npm run typecheck && npm test && npm run build
npm run e2e            # Docker and PostgreSQL; drops and creates the database agent_console_e2e; tool definitions in e2e/tools
```

For local work, `FAKES_HOST=127.0.0.1 node --experimental-strip-types e2e/fakes/main.ts` starts
the fake provider (`:9000`), docket (`:9001`) and runtime-controller (`:9002`). Point a
platform-api and the built server (`npm start`) at them; `npm run dev` forwards `/api` and `/auth`
to port 8480 (set `PUBLIC_URL` to the Vite address, `http://localhost:5173`).

`e2e/run.sh` reads `E2E_PG` (default `postgres:dev@host.docker.internal:55432`), `E2E_DB` and
`E2E_RESULTS` (screenshots and traces).
