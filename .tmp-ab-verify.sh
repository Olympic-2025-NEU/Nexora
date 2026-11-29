#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
cd /Users/mac/ngminh/study/Nexora
export DOCKER_HOST="${DOCKER_HOST:-unix:///Users/mac/.docker/run/docker.sock}"
LOG=/Users/mac/ngminh/study/Nexora/.tmp-ab-verify.log
exec > >(tee "$LOG") 2>&1

echo "=== verify $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="

echo '==== ps A ===='
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a ps -a
echo '==== ps B ===='
docker compose -f deploy/compose.yml --env-file deploy/instances/b.env -p nexora-b ps -a

echo '==== networks / volumes ===='
docker network ls --format '{{.Name}}' | rg 'nexora-[ab]' | sort || true
docker volume ls --format '{{.Name}}' | rg '^nexora-[ab]_' | sort || true

echo '==== gateway curls ===='
for url in \
  http://127.0.0.1:19080/gateway/ping \
  http://127.0.0.1:19081/gateway/ping
do
  echo -n "$url -> "
  curl -fsS -m 5 "$url" && echo || echo FAIL
done

echo '==== smoke A ===='
bash deploy/scripts/smoke.sh a nexora-a
echo A_SMOKE_OK

echo '==== smoke B ===='
bash deploy/scripts/smoke.sh b nexora-b
echo B_SMOKE_OK

echo '==== published ports ===='
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' | rg 'nexora-[ab]|NAMES' || true

echo "=== DONE $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
