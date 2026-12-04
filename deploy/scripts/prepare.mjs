// SPDX-License-Identifier: AGPL-3.0-only
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { validateConfig } from "../config.mjs";
import { isUuid, resolveInstanceTrustId } from "./instance-trust-id.mjs";

const instance = process.argv[2];
if (!/^[abc]$/.test(instance ?? "")) {
  console.error("Choose instance a, b, or c");
  process.exit(1);
}

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, "instances", `${instance}.env.example`);
const target = resolve(root, "instances", `${instance}.env`);

function ensureIssuerUuid(text) {
  const env = parseEnv(text);
  if (env.NEXORA_ISSUER_INSTANCE_ID && isUuid(env.NEXORA_ISSUER_INSTANCE_ID)) {
    return text;
  }
  const trustId = resolveInstanceTrustId({
    ...env,
    NEXORA_ISSUER_INSTANCE_ID: undefined,
    INSTANCE_TRUST_SECRET: env.INSTANCE_TRUST_SECRET || randomUUID(),
  });
  if (/^NEXORA_ISSUER_INSTANCE_ID=/m.test(text)) {
    return text.replace(
      /^NEXORA_ISSUER_INSTANCE_ID=.*$/m,
      `NEXORA_ISSUER_INSTANCE_ID=${trustId}`,
    );
  }
  let next = `${text.trimEnd()}\nNEXORA_ISSUER_INSTANCE_ID=${trustId}\n`;
  if (!/^ALLOW_LOCAL_FEDERATION_URLS=/m.test(next)) {
    next += "ALLOW_LOCAL_FEDERATION_URLS=true\n";
  }
  return next;
}

try {
  const credentials = new Map();
  let text = readFileSync(source, "utf8").replace(/CHANGE_ME_[A-Z0-9_]+/g, (marker) => {
    if (marker.includes("ISSUER_UUID")) {
      if (!credentials.has(marker)) credentials.set(marker, randomUUID());
      return credentials.get(marker);
    }
    if (!credentials.has(marker)) credentials.set(marker, randomBytes(24).toString("hex"));
    return credentials.get(marker);
  });
  text = ensureIssuerUuid(text);
  validateConfig(parseEnv(text));
  // Exclusive creation: never overwrite local credentials on repeat runs.
  writeFileSync(target, text, { flag: "wx", mode: 0o600 });
  console.log(`Created deploy/instances/${instance}.env`);
} catch (error) {
  if (error.code === "EEXIST") {
    // Backfill trust UUID + local SSRF flag on existing env without clobbering secrets.
    const current = readFileSync(target, "utf8");
    const next = ensureIssuerUuid(
      /ALLOW_LOCAL_FEDERATION_URLS=/m.test(current)
        ? current
        : `${current.trimEnd()}\nALLOW_LOCAL_FEDERATION_URLS=true\n`,
    );
    if (next !== current) {
      writeFileSync(target, next, { mode: 0o600 });
      console.log(`Updated deploy/instances/${instance}.env with NEXORA_ISSUER_INSTANCE_ID (ADR 0021)`);
    } else {
      console.log(`Using existing deploy/instances/${instance}.env`);
    }
  } else {
    console.error("Could not prepare instance env");
    process.exitCode = 1;
  }
}
