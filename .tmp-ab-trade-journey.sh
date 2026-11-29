#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Seed A/B, wire federation transport, configure partners, run goods journey A→B (and B→A).
set -euo pipefail
cd /Users/mac/ngminh/study/Nexora
export DOCKER_HOST="${DOCKER_HOST:-unix:///Users/mac/.docker/run/docker.sock}"
export DEMO_ONLY=true
export DEMO_SKIP_REVERSE="${DEMO_SKIP_REVERSE:-0}"
LOG=/Users/mac/ngminh/study/Nexora/.tmp-ab-trade-journey.log
exec > >(tee "$LOG") 2>&1

echo "=== ab-trade $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="

echo '==== 0) ensure c.env exists (secrets pairing only; C stack not required) ===='
DEMO_ONLY=true node deploy/scripts/prepare.mjs c || true

echo '==== 1) federation M2M secrets in ignored env files ===='
DEMO_ONLY=true node deploy/scripts/prepare-abc-federation.mjs

echo '==== 2) local TLS certs for federation gateway DNS ===='
mkdir -p deploy/certs
if [[ ! -f deploy/certs/local.pem || ! -f deploy/certs/local-key.pem ]]; then
  mkcert -install
  (
    cd deploy/certs
    mkcert -cert-file local.pem -key-file local-key.pem \
      localhost "*.localhost" 127.0.0.1 ::1 \
      gateway-a.nexora.test gateway-b.nexora.test gateway-c.nexora.test \
      "*.nexora.test"
  )
fi
cp "$(mkcert -CAROOT)/rootCA.pem" deploy/certs/rootCA.pem

echo '==== 3) shared federation network ===='
docker network inspect nexora-federation >/dev/null 2>&1 || docker network create nexora-federation

echo '==== 4) render APISIX routes + recreate A/B with federation overlay ===='
for i in a b; do
  node deploy/scripts/render-apisix-routes.mjs "deploy/instances/$i.env"
  docker compose \
    -f deploy/compose.yml \
    -f deploy/compose.local-admin.yml \
    -f deploy/compose.federation-demo.yml \
    --env-file "deploy/instances/$i.env" \
    -p "nexora-$i" \
    --profile apps \
    up -d --force-recreate gateway worker keycloak-bootstrap erp
done

echo '==== 5) wait gateways ===='
for port in 19080 19081; do
  for _ in $(seq 1 60); do
    if curl -fsS -m 2 "http://127.0.0.1:${port}/gateway/ping" >/dev/null 2>&1; then
      echo "gateway :$port up"
      break
    fi
    sleep 2
  done
done

echo '==== 6) fix demo users (clear MFA) ===='
DEMO_ONLY=true node deploy/scripts/fix-local-demo-users.mjs deploy/instances/a.env
DEMO_ONLY=true node deploy/scripts/fix-local-demo-users.mjs deploy/instances/b.env

echo '==== 7) seed fixtures A/B ===='
DEMO_ONLY=true node deploy/scripts/seed-abc.mjs a
DEMO_ONLY=true node deploy/scripts/seed-abc.mjs b

echo '==== 8) configure A↔B partner connections only ===='
DEMO_ONLY=true node --input-type=module <<'JS'
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
const layouts = [
  { instance: "a", peers: [{ name: "b", outgoing: 1, incoming: 1 }] },
  { instance: "b", peers: [{ name: "a", outgoing: 1, incoming: 1 }] },
];
for (const layout of layouts) {
  const path = resolve(root, "deploy/instances", `${layout.instance}.env`);
  const env = parseEnv(readFileSync(path, "utf8"));
  const project = `nexora-${layout.instance}`;
  const compose = spawnSync("docker", ["compose", "-f", "deploy/compose.yml",
    "--env-file", path, "-p", project, "ps", "-q", "postgres"],
  { cwd: root, encoding: "utf8" });
  if (compose.status !== 0 || !compose.stdout.trim())
    throw new Error(`Postgres not running: ${project}`);
  const url = new URL(env.MIGRATOR_DATABASE_URL);
  url.hostname = "127.0.0.1";
  url.port = env.POSTGRES_HOST_PORT;
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  try {
    const org = await db.organization.findUniqueOrThrow({ where: { singletonSlot: 1 } });
    if (org.instanceId !== `nexora-${layout.instance}`)
      throw new Error(`DB identity mismatch: ${project}`);
    for (const peer of layout.peers) {
      const outgoingId = env[`FEDERATION_OUTBOUND_CLIENT_${peer.outgoing}_ID`];
      const incomingId = env[`FEDERATION_INBOUND_CLIENT_${peer.incoming}_ID`];
      const secret = env[`FEDERATION_OUTBOUND_SECRET_${peer.outgoing}`];
      if (!outgoingId || !incomingId || !secret) throw new Error(`Missing M2M: ${project}->${peer.name}`);
      const partner = await db.partner.findUniqueOrThrow({
        where: { issuerInstanceId: `nexora-${peer.name}` },
      });
      const data = {
        endpointUrl: `https://gateway-${peer.name}.nexora.test:9443/api/v1/federation/events`,
        outboundTokenUrl: `https://gateway-${peer.name}.nexora.test:9443/realms/nexora/protocol/openid-connect/token`,
        outboundClientId: outgoingId,
        outboundSecretRef: `env:FEDERATION_OUTBOUND_SECRET_${peer.outgoing}`,
        outboundAudience: "erp-browser",
        inboundClientId: incomingId,
        allowedInboundScope: "federation:write",
        status: "active",
      };
      await db.partnerConnection.upsert({
        where: { partnerId: partner.id },
        create: { id: randomUUID(), partnerId: partner.id, ...data },
        update: data,
      });
      console.log(`Configured ${project} ↔ nexora-${peer.name}`);
    }
  } finally {
    await db.$disconnect();
  }
}
JS

echo '==== 9) Flowable BPMN ===='
bash deploy/scripts/deploy-flowable.sh a nexora-a
bash deploy/scripts/deploy-flowable.sh b nexora-b

echo '==== 10) journey A→B (optional B→A) ===='
DEMO_ONLY=true DEMO_SKIP_REVERSE="$DEMO_SKIP_REVERSE" node deploy/scripts/journey-ab-goods.mjs

echo "=== DONE $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
