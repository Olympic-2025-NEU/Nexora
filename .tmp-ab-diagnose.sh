#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
set -uo pipefail
cd /Users/mac/ngminh/study/Nexora
export DOCKER_HOST="${DOCKER_HOST:-unix:///Users/mac/.docker/run/docker.sock}"
LOG=/Users/mac/ngminh/study/Nexora/.tmp-ab-diagnose.log
exec > >(tee "$LOG") 2>&1

echo "=== diagnose $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="

for proj in nexora-a nexora-b; do
  echo "==== $proj core-data / flowable / gateway logs (tail) ===="
  docker compose -f deploy/compose.yml --env-file "deploy/instances/${proj#nexora-}.env" -p "$proj" logs --tail=40 core-data flowable gateway 2>&1 || true
done

echo '==== in-network probes A ===='
docker run --rm --network nexora-a_internal curlimages/curl:8.12.1 -fsS -m 5 http://core-data:8080/health/live || echo 'A core-data live FAIL'
docker run --rm --network nexora-a_internal curlimages/curl:8.12.1 -fsS -m 5 http://core-data:8080/health/ready || echo 'A core-data ready FAIL'
docker run --rm --network nexora-a_internal curlimages/curl:8.12.1 -fsS -m 5 http://flowable:8080/flowable-rest/service/management/engine -u "dummy:dummy" || echo 'A flowable probe note'
# Use env passwords without printing them
set -a
# shellcheck disable=SC1091
source <(grep -E '^(FLOWABLE_ADMIN_USER|FLOWABLE_ADMIN_PASSWORD)=' deploy/instances/a.env | sed 's/^/export /')
set +a
docker run --rm --network nexora-a_internal curlimages/curl:8.12.1 -fsS -m 8 \
  -u "${FLOWABLE_ADMIN_USER}:${FLOWABLE_ADMIN_PASSWORD}" \
  http://flowable:8080/flowable-rest/service/management/engine && echo || echo 'A flowable engine FAIL'

echo '==== gateway path probes A (host) ===='
curl -fsS -m 5 http://127.0.0.1:19080/gateway/ping; echo
curl -fsS -m 5 -o /tmp/a-core-live.body -w 'core via gw live HTTP %{http_code}\n' http://127.0.0.1:19080/core/health/live || true
curl -fsS -m 5 -o /tmp/a-core-ready.body -w 'core via gw ready HTTP %{http_code}\n' http://127.0.0.1:19080/core/health/ready || true
curl -fsS -m 5 -o /tmp/a-erp-live.body -w 'erp via gw live HTTP %{http_code}\n' http://127.0.0.1:19080/erp/api/v1/health/live || true
head -c 200 /tmp/a-core-live.body 2>/dev/null; echo
head -c 200 /tmp/a-core-ready.body 2>/dev/null; echo

echo '==== smoke.mjs expected URLs (from script) ===='
sed -n '1,120p' deploy/scripts/smoke.mjs

echo '=== DONE ==='
