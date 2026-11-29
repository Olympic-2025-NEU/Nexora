#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
cd /Users/mac/ngminh/study/Nexora
export DOCKER_HOST="${DOCKER_HOST:-unix:///Users/mac/.docker/run/docker.sock}"
LOG=/Users/mac/ngminh/study/Nexora/.tmp-ab-docker-setup.log
exec > >(tee "$LOG") 2>&1

echo "=== start $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
echo "branch=$(git branch --show-current)"
echo "head=$(git rev-parse --short HEAD)"
docker info --format 'Server={{.ServerVersion}} Running={{.ContainersRunning}}' || {
  echo "Docker daemon not reachable"; exit 1;
}

compose_a=(docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml --env-file deploy/instances/a.env -p nexora-a --profile apps)
compose_b=(docker compose -f deploy/compose.yml -f deploy/compose.local-admin.yml --env-file deploy/instances/b.env -p nexora-b --profile apps)

echo "=== config -q ==="
"${compose_a[@]}" config -q
"${compose_b[@]}" config -q

echo "=== up A (build) ==="
"${compose_a[@]}" up -d --build
echo "A_UP_DONE"

echo "=== up B (build) ==="
"${compose_b[@]}" up -d --build
echo "B_UP_DONE"

echo "=== deploy flowable A/B (required before smoke) ==="
bash deploy/scripts/deploy-flowable.sh a nexora-a
bash deploy/scripts/deploy-flowable.sh b nexora-b

echo "=== smoke A ==="
bash deploy/scripts/smoke.sh a nexora-a
echo "A_SMOKE_DONE"

echo "=== smoke B ==="
bash deploy/scripts/smoke.sh b nexora-b
echo "B_SMOKE_DONE"

echo "=== ps A ==="
docker compose -f deploy/compose.yml --env-file deploy/instances/a.env -p nexora-a ps -a
echo "=== ps B ==="
docker compose -f deploy/compose.yml --env-file deploy/instances/b.env -p nexora-b ps -a

echo "=== published ports ==="
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' | rg 'nexora-[ab]|PORTS' || docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

echo "=== gateway curls ==="
curl -fsS "http://127.0.0.1:19080/gateway/ping" && echo
curl -fsS "http://127.0.0.1:19081/gateway/ping" && echo

echo "=== volumes ==="
docker volume ls --format '{{.Name}}' | rg '^nexora-[ab]_' | sort

echo "=== networks ==="
docker network ls --format '{{.Name}}' | rg 'nexora-[ab]' | sort

echo "=== DONE $(date -u +%Y-%m-%dT%H:%M:%SZ) EXIT:0 ==="
