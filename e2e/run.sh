#!/usr/bin/env bash
# Playwright against the real platform-api. Needs Docker and a PostgreSQL reachable from
# containers; the database E2E_DB on it is dropped and created again.
set -euo pipefail
cd "$(dirname "$0")/.."

PG=${E2E_PG:-postgres:dev@host.docker.internal:55432}
DB=${E2E_DB:-agent_console_e2e}
NET=agent-console-e2e
PREFIX=agent-console-e2e
PLAYWRIGHT=mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199
NODE=node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
TMP=$PWD/e2e/.tmp
RESULTS=${E2E_RESULTS:-$TMP/results}
HOST=(--add-host host.docker.internal:host-gateway)

cleanup() {
  status=$?
  if [ $status -ne 0 ]; then
    for name in api worker console; do
      echo "--- $name"; docker logs --tail 30 "$PREFIX-$name" 2>&1 || true
    done
  fi
  for name in playwright console worker api fakes; do
    docker rm -f "$PREFIX-$name" >/dev/null 2>&1 || true
  done
  docker network rm $NET >/dev/null 2>&1 || true
  exit $status
}
trap cleanup EXIT

mkdir -p "$TMP" "$RESULTS"
rm -f "$TMP/restart-api"
docker build -q --build-context contracts=../platform-ops/contracts -t agent-console . >/dev/null
docker build -q --build-context contracts=../platform-ops/contracts \
  --build-context catalog=../agent-catalog -t agent-console-e2e-platform-api ../platform-api >/dev/null

docker network create $NET >/dev/null
docker run --rm "${HOST[@]}" postgres:16-alpine psql -q "postgresql://$PG/postgres" \
  -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"

openssl ecparam -name prime256v1 -genkey -noout -out "$TMP/run-token.pem"
chmod 644 "$TMP/run-token.pem" # a throwaway key, read by uid 10001
DATA_KEY=$(openssl rand -base64 32 | tr '+/' '-_')
echo e2e-only >"$TMP/catalog-token" && chmod 644 "$TMP/catalog-token"

run() { # name memory [docker args...]
  local name=$1 memory=$2
  shift 2
  docker run -d --name "$PREFIX-$name" --network $NET --network-alias "$name" \
    --memory "$memory" "${HOST[@]}" "$@" >/dev/null
}

run fakes 128m -e FAKES_HOST=fakes -e TOKEN_TTL=20 -v "$PWD/e2e/fakes:/fakes:ro" \
  "$NODE" node --experimental-strip-types /fakes/main.ts

API_ENV=(
  -e PLATFORM_DATABASE_URL="postgresql+psycopg://$PG/$DB"
  -e PLATFORM_OIDC_ISSUER=http://fakes:9000 -e PLATFORM_OIDC_AUDIENCE=platform-api
  -e PLATFORM_OIDC_JWKS_URL=http://fakes:9000/jwks
  -e PLATFORM_RUN_TOKEN_KEY_FILE=/run/key.pem -e PLATFORM_PSEUDONYM_KEY=e2e-only
  -e PLATFORM_DOCKET_URL=http://fakes:9001 -e PLATFORM_RUNTIME_URL=http://fakes:9002
  -e PLATFORM_RUNTIME_TOKEN=e2e-only -e PLATFORM_HEARTBEAT_TIMEOUT_SECONDS=600
  -e PLATFORM_POLL_SECONDS=1
  -e PLATFORM_MAX_RUNNING_PER_TEAM=100 # the tests leave runs running
  -e PLATFORM_WORKER_CONCURRENCY=200   # and each of them holds a worker slot
  -e PLATFORM_CONTENT_STORE_URL=http://fakes:9004 -e PLATFORM_GITHUB_API_URL=http://fakes:9004
  -e PLATFORM_CATALOG_REPO=acme/agent-catalog -e PLATFORM_CATALOG_TOKEN_FILE=/run/catalog-token
  -e PLATFORM_LITELLM_URL=http://fakes:9004 -e PLATFORM_LITELLM_API_KEY=e2e-only
  -e PLATFORM_FLOWS_DIR=/run/flows
  -v "$TMP/catalog-token:/run/catalog-token:ro" -v "$PWD/e2e/flows:/run/flows:ro"
  -e PLATFORM_TOOLS_DIR=/run/tools -e PLATFORM_DATA_KEY="$DATA_KEY"
  -v "$TMP/run-token.pem:/run/key.pem:ro" -v "$PWD/e2e/tools:/run/tools:ro"
)
docker run --rm --network $NET --memory 384m "${HOST[@]}" "${API_ENV[@]}" \
  agent-console-e2e-platform-api alembic upgrade head
run api 384m "${API_ENV[@]}" agent-console-e2e-platform-api
run worker 256m "${API_ENV[@]}" agent-console-e2e-platform-api python -m platform_api.worker
run console 128m -e PUBLIC_URL=http://console:8480 -e PLATFORM_API_URL=http://api:8401 \
  -e OIDC_ISSUER=http://fakes:9000 -e OIDC_CLIENT_ID=agent-console -e OIDC_ALLOW_HTTP=true \
  -e 'LANGFUSE_TRACE_URL=https://langfuse.example.test/trace/{trace_id}' agent-console

# A test asks for an API restart by creating e2e/.tmp/restart-api.
run playwright 1g --shm-size 256m --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD:/work:ro" -v "$TMP:/work/e2e/.tmp" \
  -v "$RESULTS:/results" -w /work -e CI=1 "$PLAYWRIGHT" \
  npx playwright test --config e2e/playwright.config.ts
docker logs -f "$PREFIX-playwright" &
while [ "$(docker inspect -f '{{.State.Running}}' "$PREFIX-playwright")" = true ]; do
  if [ -f "$TMP/restart-api" ]; then
    docker restart "$PREFIX-api" >/dev/null
    rm -f "$TMP/restart-api"
  fi
  sleep 0.3
done
wait
exit "$(docker inspect -f '{{.State.ExitCode}}' "$PREFIX-playwright")"
