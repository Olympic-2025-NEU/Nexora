#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Finish verification on already-up nexora-a / nexora-b stacks.
set -euo pipefail
cd /Users/mac/ngminh/study/Nexora
export DOCKER_HOST="${DOCKER_HOST:-unix:///Users/mac/.docker/run/docker.sock}"
LOG=/Users/mac/ngminh/study/Nexora/.tmp-ab-finish.log
exec > >(tee "$LOG") 2>&1

echo "=== finish $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="

echo '==== core-data live/ready A (in-network) ===='
for path in /api/v1/health/live /api/v1/health/ready; do
  code=$(docker run --rm --network nexora-a_internal curlimages/curl:8.12.1 \
    -sS -m 8 -o /tmp/body -w '%{http_code}' "http://core-data:8080$path" || echo ERR)
  echo "A $path -> HTTP $code"
  docker run --rm --network nexora-a_internal curlimages/curl:8.12.1 \
    -fsS -m 8 "http://core-data:8080$path" || true
  echo
done

echo '==== clamav ping A ===='
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a \
  exec -T clamav clamdscan --ping 2>&1 || echo 'clamav ping failed (amd64-on-arm common)'

echo '==== core-data logs A (tail) ===='
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a logs --tail=30 core-data || true

echo '==== deploy flowable A/B ===='
bash deploy/scripts/deploy-flowable.sh a nexora-a
bash deploy/scripts/deploy-flowable.sh b nexora-b

echo '==== smoke A ===='
bash deploy/scripts/smoke.sh a nexora-a || echo "A_SMOKE_EXIT:$?"
echo '==== smoke B ===='
bash deploy/scripts/smoke.sh b nexora-b || echo "B_SMOKE_EXIT:$?"

echo '==== gateway curls ===='
curl -fsS http://127.0.0.1:19080/gateway/ping; echo
curl -fsS http://127.0.0.1:19081/gateway/ping; echo

echo "=== DONE $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
