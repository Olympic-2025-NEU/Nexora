// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { PrismaClient } from "@prisma/client";

const slot = process.argv[2] || "a";
const id = process.argv[3];
if (!id) {
  console.error("Usage: node deploy/scripts/inspect-receipt.mjs a <receiptId>");
  process.exit(1);
}
const env = parseEnv(readFileSync(new URL(`../instances/${slot}.env`, import.meta.url), "utf8"));
const url = new URL(env.APP_DATABASE_URL);
url.hostname = "127.0.0.1";
url.port = env.POSTGRES_HOST_PORT;
const db = new PrismaClient({ datasources: { db: { url: url.href } } });
try {
  const doc = await db.document.findUnique({
    where: { id },
    include: { lines: true, receiptDetail: true },
  });
  console.log("DOC", JSON.stringify(doc, (_, v) =>
    typeof v === "object" && v !== null && typeof v.toFixed === "function" ? String(v) : v, 2));
  for (const line of doc?.lines ?? []) {
    const batch = await db.batch.findUnique({ where: { id: line.batchId } });
    const warehouse = await db.warehouse.findUnique({ where: { id: line.warehouseId } });
    const uom = await db.productVariantUom.findFirst({
      where: { productVariantId: line.productVariantId, uomId: line.uomId },
    });
    console.log("LINE", line.id, {
      batchId: line.batchId,
      qualityStatus: batch?.qualityStatus,
      expiresOn: batch?.expiresOn,
      productVariantId: line.productVariantId,
      batchVariantId: batch?.productVariantId,
      warehouseStatus: warehouse?.status,
      uomLink: Boolean(uom),
      quantity: String(line.quantity),
    });
  }
} finally {
  await db.$disconnect();
}
