// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Federation transport smoke (technical ACK). ADR 0021: host-published URL path.
 *
 * From host (preferred — same path as prod HTTPS, loopback stand-in):
 *   $env:DEMO_ONLY="true"
 *   node deploy/scripts/smoke-abc-federation.mjs a b 1
 *
 * From sending worker (optional): copy script, pass RECEIVER_PUBLIC_BASE_URL + trust UUIDs.
 * Uses host.docker.internal for 127.0.0.1 PUBLIC_BASE_URL so the container can reach host ports.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { workerReachableOrigin } from "./demo-partner-url.mjs";
import { isUuid, resolveInstanceTrustId } from "./instance-trust-id.mjs";

const [sender, receiver, slot] = process.argv.slice(2);
if (process.env.DEMO_ONLY !== "true" || !["a", "b", "c"].includes(sender) ||
    !["a", "b", "c"].includes(receiver) || !["1", "2"].includes(slot))
  throw new Error("DEMO_ONLY=true and sender/receiver a|b|c plus secret slot 1|2 required");

function tryLoadEnv(instance) {
  const candidates = [
    resolve(import.meta.dirname, "../instances", `${instance}.env`),
    resolve(process.cwd(), "deploy/instances", `${instance}.env`),
  ];
  for (const file of candidates) {
    if (existsSync(file)) return parseEnv(readFileSync(file, "utf8"));
  }
  return null;
}

const senderEnv = tryLoadEnv(sender);
const receiverEnv = tryLoadEnv(receiver);

const clientId =
  process.env.FEDERATION_SMOKE_CLIENT_ID ||
  senderEnv?.[`FEDERATION_OUTBOUND_CLIENT_${slot}_ID`] ||
  `nexora-${sender}-to-${receiver}`;
const clientSecret =
  process.env[`FEDERATION_OUTBOUND_SECRET_${slot}`] ||
  senderEnv?.[`FEDERATION_OUTBOUND_SECRET_${slot}`];
assert.ok(clientSecret, "Missing outbound secret (env or sender instance .env)");

const senderTrust =
  process.env.SENDER_ISSUER_INSTANCE_ID ||
  (senderEnv ? resolveInstanceTrustId(senderEnv) : process.env.NEXORA_ISSUER_INSTANCE_ID);
const receiverTrust =
  process.env.RECEIVER_ISSUER_INSTANCE_ID ||
  (receiverEnv ? resolveInstanceTrustId(receiverEnv) : null);
assert.ok(isUuid(senderTrust), "Sender trust id must be UUID (NEXORA_ISSUER_INSTANCE_ID / .env)");
assert.ok(isUuid(receiverTrust), "Receiver trust id must be UUID (peer .env or RECEIVER_ISSUER_INSTANCE_ID)");

const receiverPublic =
  process.env.RECEIVER_PUBLIC_BASE_URL ||
  receiverEnv?.PUBLIC_BASE_URL ||
  `http://127.0.0.1:${{ a: 19080, b: 19081, c: 19082 }[receiver]}`;
// Host smoke keeps loopback; in-container needs host.docker.internal (same as worker outbound).
const inContainer =
  process.env.FEDERATION_SMOKE_IN_CONTAINER === "1" || existsSync("/.dockerenv");
const base = inContainer
  ? workerReachableOrigin(receiverPublic)
  : new URL(String(receiverPublic).replace(/\/$/, "")).origin;

const tokenResponse = await fetch(`${base}/realms/nexora/protocol/openid-connect/token`, {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
  }),
});
assert.equal(tokenResponse.status, 200, `Token endpoint returned ${tokenResponse.status}`);
const { access_token: token } = await tokenResponse.json();
assert.ok(token, "Token endpoint did not return an access token");
const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
const browserPort = { a: 18080, b: 18081, c: 18082 }[receiver];
const acceptedIssuers = new Set([
  `http://127.0.0.1:${browserPort}/realms/nexora`,
  // Some local stacks still mint with container hostname (Keycloak internal).
  "http://keycloak:8080/realms/nexora",
  `http://keycloak-${receiver}:8080/realms/nexora`,
]);
assert.ok(
  acceptedIssuers.has(claims.iss),
  `Unexpected iss ${claims.iss}`,
);
assert.equal(claims.azp, clientId);
assert.ok([claims.aud].flat().includes("erp-browser"));
assert.ok(claims.scope.split(" ").includes("federation:write"));

const now = new Date().toISOString();
const batchId = randomUUID();
const envelope = {
  schemaVersion: "1.0", messageId: randomUUID(), eventId: randomUUID(),
  eventType: "transfer.announced.v1", issuerInstanceId: senderTrust,
  recipientInstanceId: receiverTrust, occurredAt: now, publishedAt: now,
  correlationId: randomUUID(), causationId: randomUUID(),
  sourceDocument: { type: "partner_transfer", id: randomUUID(), version: 2 },
  lots: [{
    sourceLineId: randomUUID(),
    originLot: { issuerInstanceId: senderTrust, lotId: batchId },
    senderBatch: { instanceId: senderTrust, batchId },
    product: { instanceId: senderTrust, productId: randomUUID() },
    quantity: "1", unit: "EA",
  }],
  upstreamReferences: [], evidence: [], sharingPolicyVersion: "v1",
  linkedIssueId: randomUUID(), sentQuantity: "1",
};
const body = JSON.stringify(envelope);
async function send() {
  const response = await fetch(`${base}/api/v1/federation/events`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body,
  });
  const result = await response.json();
  assert.equal(
    response.status,
    202,
    `Event endpoint returned ${response.status}: ${result.code ?? "unknown"}`,
  );
  return result;
}
const first = await send();
const replay = await send();
assert.equal(first.messageId, envelope.messageId);
assert.equal(first.ackId, replay.ackId);
assert.equal(first.status, "pending_dependency");
console.log(JSON.stringify({
  direction: `${sender}->${receiver}`,
  base,
  senderTrust,
  receiverTrust,
  tokenStatus: tokenResponse.status,
  eventStatus: 202,
  ackStatus: first.status,
  replaySameAck: true,
  messageId: envelope.messageId,
}));
