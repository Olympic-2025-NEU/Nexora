// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { PrismaClient } from "@prisma/client";

const slot = process.argv[2] || "a";
const id = process.argv[3];
if (!id) {
  console.error("Usage: node deploy/scripts/mark-batch-available.mjs a <batchId>");
  process.exit(1);
}
const env = parseEnv(readFileSync(new URL(`../instances/${slot}.env`, import.meta.url), "utf8"));
const url = new URL(env.APP_DATABASE_URL);
url.hostname = "127.0.0.1";
url.port = env.POSTGRES_HOST_PORT;
const db = new PrismaClient({ datasources: { db: { url: url.href } } });
try {
  const before = await db.batch.findUniqueOrThrow({ where: { id } });
  const updated = await db.batch.update({
    where: { id },
    data: { qualityStatus: "available", version: { increment: 1 } },
  });
  console.log(
    JSON.stringify({
      id,
      before: before.qualityStatus,
      after: updated.qualityStatus,
      version: updated.version,
    }),
  );
} finally {
  await db.$disconnect();
}
