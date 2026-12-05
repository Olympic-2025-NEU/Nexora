// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shared helpers for the sequential demo seed suite.
 * Idempotent IDs via SHA-256 → UUID v4-shaped; transparent phase logging.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { PrismaClient, Prisma } from "@prisma/client";

export const MIGRATION_IDS = Object.freeze({
  UOM_CAI: "aaaaaaaa-0001-4000-8000-000000000001",
  UOM_KG: "aaaaaaaa-0001-4000-8000-000000000002",
  UOM_L: "aaaaaaaa-0001-4000-8000-000000000003",
  CAT_UNCATEGORIZED: "bbbbbbbb-0001-4000-8000-000000000001",
  PRICE_LIST_DEFAULT: "cccccccc-0001-4000-8000-000000000001",
});

export const SCALES = Object.freeze({
  small: {
    products: 24,
    suppliers: 8,
    customers: 10,
    warehouses: 1,
    receipts: 12,
    draftOrders: 8,
    fulfilledOrders: 6,
    batchesPerProduct: 1,
  },
  medium: {
    products: 80,
    suppliers: 25,
    customers: 30,
    warehouses: 2,
    receipts: 40,
    draftOrders: 25,
    fulfilledOrders: 20,
    batchesPerProduct: 1,
  },
  large: {
    products: 160,
    suppliers: 40,
    customers: 50,
    warehouses: 3,
    receipts: 80,
    draftOrders: 40,
    fulfilledOrders: 40,
    batchesPerProduct: 2,
  },
});

/** @param {string} material @param {string} label */
export function stableUuid(material, label) {
  const hex = createHash("sha256").update(`${material}:${label}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function stripDiacritics(value) {
  return String(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function normalizeSearchKey(raw) {
  return stripDiacritics(String(raw).trim().replace(/\s+/g, " ")).toLowerCase();
}

export function uomNameKey(raw) {
  const key = stripDiacritics(String(raw).trim())
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
  if (!key || key.length > 32) throw new Error(`Invalid UOM nameKey from "${raw}"`);
  return key;
}

export function dec(value) {
  return new Prisma.Decimal(value);
}

export function pad(n, width = 3) {
  return String(n).padStart(width, "0");
}

/**
 * Transparent phase logger — prints numbered steps and counters.
 */
export function createLogger() {
  const started = Date.now();
  let phaseNo = 0;
  const summary = [];

  return {
    banner(title, meta = {}) {
      console.log("\n════════════════════════════════════════════════════════════");
      console.log(` NEXORA DEMO SEED — ${title}`);
      console.log("════════════════════════════════════════════════════════════");
      for (const [k, v] of Object.entries(meta)) console.log(`  ${k}: ${v}`);
      console.log("");
    },
    phase(name, detail = "") {
      phaseNo += 1;
      const suffix = detail ? ` — ${detail}` : "";
      console.log(`\n── Phase ${pad(phaseNo, 2)}. ${name}${suffix}`);
    },
    step(msg) {
      console.log(`   · ${msg}`);
    },
    ok(msg, counts = {}) {
      const parts = Object.entries(counts)
        .map(([k, v]) => `${k}=${v}`)
        .join(" ");
      console.log(`   ✓ ${msg}${parts ? `  [${parts}]` : ""}`);
      summary.push({ phase: phaseNo, msg, counts });
    },
    warn(msg) {
      console.warn(`   ! ${msg}`);
    },
    fail(msg) {
      console.error(`   ✗ ${msg}`);
    },
    finish(extra = {}) {
      const elapsedMs = Date.now() - started;
      console.log("\n════════════════════════════════════════════════════════════");
      console.log(` DONE in ${(elapsedMs / 1000).toFixed(1)}s`);
      for (const [k, v] of Object.entries(extra)) console.log(`  ${k}: ${v}`);
      console.log("════════════════════════════════════════════════════════════\n");
      return { elapsedMs, summary };
    },
    get phaseCount() {
      return phaseNo;
    },
  };
}

/**
 * Load instance env and rewrite DATABASE_URL for host-side Prisma.
 * @param {string} instance a|b|c
 * @param {string} root repo root (nexora/)
 */
export function loadInstanceEnv(instance, root) {
  if (!/^[abc]$/.test(instance)) throw new Error("instance must be a|b|c");
  const file = resolve(root, "deploy", "instances", `${instance}.env`);
  // Strip UTF-8 BOM so the first key is not "\uFEFFINSTANCE_ID".
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const raw = parseEnv(text);
  /** @type {Record<string, string>} */
  const values = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined) values[k.trim()] = String(v).trim();
  }
  if (values.INSTANCE_ID !== instance) {
    throw new Error(
      `INSTANCE_ID mismatch in ${file}: got ${JSON.stringify(values.INSTANCE_ID)}`,
    );
  }
  const localUrl = new URL(values.MIGRATOR_DATABASE_URL);
  localUrl.hostname = "127.0.0.1";
  localUrl.port = values.POSTGRES_HOST_PORT;
  return {
    values,
    databaseUrl: localUrl.href,
    env: {
      ...process.env,
      ...values,
      DATABASE_URL: localUrl.href,
      NODE_ENV:
        process.env.NODE_ENV === "production"
          ? "development"
          : process.env.NODE_ENV || "development",
    },
  };
}

export function createPrisma(databaseUrl) {
  return new PrismaClient({ datasources: { db: { url: databaseUrl } } });
}

export { Prisma, randomUUID };
