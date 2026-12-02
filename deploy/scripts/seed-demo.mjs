// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sequential demo seed suite — tens to hundreds of realistic ERP records.
 *
 * Business cycle order (do not reorder):
 *   1. Prerequisites (seed-system must already have org + admin)
 *   2. UOMs
 *   3. Categories (tree)
 *   4. Warehouses
 *   5. Local suppliers
 *   6. Customers (partner stubs)
 *   7. Products / variants / prices
 *   8. Batches
 *   9. Goods receipts + stock (inbound)
 *  10. Sales orders + goods issues + sale records (outbound)
 *
 * Usage:
 *   node deploy/scripts/seed-demo.mjs <a|b|c> [small|medium|large]
 *
 * Env:
 *   Requires deploy/instances/{instance}.env and running Postgres (host port).
 *   Refuses NODE_ENV=production.
 *   Optional: SEED_DEMO_SCALE overrides argv scale (default medium).
 *
 * Idempotent: stable UUIDs + create-if-missing. Safe to re-run.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createLogger, createPrisma, loadInstanceEnv } from "./seed-demo/lib.mjs";
import { buildPlan, resolveScale } from "./seed-demo/data.mjs";
import { runAllPhases } from "./seed-demo/phases.mjs";

const root = resolve(import.meta.dirname, "../..");
const instance = process.argv[2] || process.env.INSTANCE_ID;
const scaleArg = process.argv[3] || process.env.SEED_DEMO_SCALE || "medium";

if (process.env.NODE_ENV === "production") {
  console.error("seed-demo refused in production");
  process.exit(1);
}

if (!instance || !/^[abc]$/.test(instance)) {
  console.error("Usage: node deploy/scripts/seed-demo.mjs <a|b|c> [small|medium|large]");
  process.exit(2);
}

async function main() {
  const { databaseUrl, values } = loadInstanceEnv(instance, root);
  const scale = resolveScale(scaleArg);
  const plan = buildPlan(instance, scale);
  const log = createLogger();

  log.banner("Sequential business-cycle seed", {
    instance,
    scale: scale.name,
    products: scale.products,
    suppliers: scale.suppliers,
    customers: scale.customers,
    warehouses: scale.warehouses,
    receipts: scale.receipts,
    draftOrders: scale.draftOrders,
    fulfilledOrders: scale.fulfilledOrders,
    database: databaseUrl.replace(/:[^:@/]+@/, ":***@"),
    org: values.ORG_CODE,
  });

  console.log("Cycle order:");
  console.log("  UOM → Category → Warehouse → Supplier → Customer");
  console.log("  → Product → Batch → Goods Receipt (stock in)");
  console.log("  → Sales Order / Goods Issue / Sale Record (stock out)");

  const prisma = createPrisma(databaseUrl);
  try {
    const org = await prisma.organization.findUnique({ where: { singletonSlot: 1 } });
    const originIssuerInstanceId = org?.instanceId || values.NEXORA_ISSUER_INSTANCE_ID || instance;

    const state = await runAllPhases(prisma, log, plan, { originIssuerInstanceId });

    const outDir = resolve(root, "deploy", "instances", instance);
    mkdirSync(outDir, { recursive: true });
    const manifest = {
      kind: "seed-demo",
      generatedAt: new Date().toISOString(),
      instance,
      scale: scale.name,
      organizationInstanceId: originIssuerInstanceId,
      counts: state.counts,
      samples: {
        products: state.catalog.slice(0, 5).map((p) => p.sku),
        warehouses: [...state.warehouseByKey.values()].map((w) => w.code),
        suppliers: plan.suppliers.slice(0, 3).map((s) => s.code),
        customers: plan.customers.slice(0, 3).map((c) => c.code),
      },
    };
    const manifestPath = resolve(outDir, "seed-demo-manifest.json");
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    log.finish({
      manifest: manifestPath,
      products: state.catalog.length,
      batches: state.batches.length,
      suppliers: state.supplierIds.length,
      customers: state.customerIds.length,
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\nseed-demo failed:", err?.message || err);
  if (err?.stack) console.error(err.stack);
  process.exit(1);
});
