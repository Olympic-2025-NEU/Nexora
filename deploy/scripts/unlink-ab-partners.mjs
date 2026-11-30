// SPDX-License-Identifier: AGPL-3.0-only
/** Dev helper: remove A↔B partners + connections so UI can re-link (ADR 0021). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { PrismaClient } from "@prisma/client";
import { resolveInstanceTrustId } from "./instance-trust-id.mjs";

if (process.env.DEMO_ONLY !== "true") {
  console.error("DEMO_ONLY=true required");
  process.exit(1);
}

const root = resolve(import.meta.dirname, "../..");
const slots = process.argv.slice(2);
const targets = slots.length ? slots : ["a", "b"];

async function wipe(slot) {
  const env = parseEnv(readFileSync(resolve(root, "deploy/instances", `${slot}.env`), "utf8"));
  const trust = resolveInstanceTrustId(env);
  const url = new URL(env.MIGRATOR_DATABASE_URL);
  url.hostname = "127.0.0.1";
  url.port = env.POSTGRES_HOST_PORT;
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  try {
    const org = await db.organization.findUnique({ where: { singletonSlot: 1 } });
    const partners = await db.partner.findMany({ include: { connection: true } });
    const deletedConn = await db.partnerConnection.deleteMany({});
    // Drop demo federation inbox rows so partner stubs can be removed for a clean UI re-link.
    const partnerIds = partners.map((p) => p.id);
    let deletedInbox = 0;
    if (partnerIds.length) {
      const acks = await db.partnerAck.deleteMany({
        where: { inbox: { partnerId: { in: partnerIds } } },
      });
      const inbox = await db.inboxMessage.deleteMany({
        where: { partnerId: { in: partnerIds } },
      });
      deletedInbox = inbox.count + acks.count;
    }
    let deletedPartners = 0;
    let keptPartners = 0;
    for (const partner of partners) {
      try {
        await db.partner.delete({ where: { id: partner.id } });
        deletedPartners += 1;
      } catch {
        // Keep stub if transfers/sales still reference it — connection already removed.
        keptPartners += 1;
      }
    }
    console.log(
      JSON.stringify(
        {
          slot,
          localTrust: org?.instanceId ?? trust,
          beforePartners: partners.map((p) => ({
            issuer: p.issuerInstanceId,
            code: p.code,
            hadConnection: Boolean(p.connection),
            endpoint: p.connection?.endpointUrl ?? null,
          })),
          deletedConnections: deletedConn.count,
          deletedInboxRows: deletedInbox,
          deletedPartners,
          keptPartnerStubs: keptPartners,
        },
        null,
        2,
      ),
    );
  } finally {
    await db.$disconnect();
  }
}

for (const slot of targets) await wipe(slot);
console.log("Unlinked. Re-link via /partners using UUID + PUBLIC_BASE_URL (tutorial-ab-connect.md §3).");
