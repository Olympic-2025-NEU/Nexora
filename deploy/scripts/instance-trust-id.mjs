// SPDX-License-Identifier: AGPL-3.0-only
/** Resolve / mint organization.instanceId (federation trust UUID). ADR 0021. */
import { createHash, randomUUID } from "node:crypto";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/** Deterministic UUID v4-shaped id from stable material (demo / re-seed). */
export function stableUuid(material, label) {
  const hex = createHash("sha256").update(`${material}:${label}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Prefer explicit NEXORA_ISSUER_INSTANCE_ID when it is a UUID.
 * Else derive from INSTANCE_TRUST_SECRET or ORG+DB password so A≠B on one machine.
 * Never use short `nexora-${INSTANCE_ID}` as a new trust id.
 */
export function resolveInstanceTrustId(env = process.env) {
  const fromEnv = env.NEXORA_ISSUER_INSTANCE_ID?.trim();
  if (fromEnv && isUuid(fromEnv)) return fromEnv;

  const secret = env.INSTANCE_TRUST_SECRET?.trim();
  if (secret) return stableUuid(secret, "organization.instanceId");

  const material =
    `${env.ORG_CODE || ""}:${env.APP_DB_PASSWORD || env.POSTGRES_PASSWORD || env.INSTANCE_ID || randomUUID()}`;
  return stableUuid(material, "organization.instanceId");
}
