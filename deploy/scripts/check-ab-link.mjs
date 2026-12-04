// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { PrismaClient } from "@prisma/client";
import { resolveInstanceTrustId } from "./instance-trust-id.mjs";

const root = resolve(import.meta.dirname, "../..");

async function inspect(slot) {
  const env = parseEnv(readFileSync(resolve(root, "deploy/instances", `${slot}.env`), "utf8"));
  const trust = resolveInstanceTrustId(env);
  const url = new URL(env.APP_DATABASE_URL);
  url.hostname = "127.0.0.1";
  url.port = env.POSTGRES_HOST_PORT;
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  try {
    const org = await db.organization.findUnique({ where: { singletonSlot: 1 } });
    const partners = await db.partner.findMany({
      include: { connection: true },
      orderBy: { code: "asc" },
    });
    return {
      slot,
      envTrust: trust,
      orgTrust: org?.instanceId ?? null,
      publicBaseUrl: env.PUBLIC_BASE_URL,
      partners: partners.map((p) => ({
        code: p.code,
        displayName: p.displayName,
        issuerInstanceId: p.issuerInstanceId,
        status: p.status,
        connection: p.connection
          ? {
              status: p.connection.status,
              endpointUrl: p.connection.endpointUrl,
              outboundTokenUrl: p.connection.outboundTokenUrl,
              outboundClientId: p.connection.outboundClientId,
              inboundClientId: p.connection.inboundClientId,
              lastVerifiedAt: p.connection.lastVerifiedAt,
            }
          : null,
      })),
    };
  } finally {
    await db.$disconnect();
  }
}

const [a, b] = await Promise.all([inspect("a"), inspect("b")]);
const aSeesB = a.partners.find((p) => p.issuerInstanceId === b.orgTrust);
const bSeesA = b.partners.find((p) => p.issuerInstanceId === a.orgTrust);
const linked =
  Boolean(aSeesB?.connection?.status === "active") &&
  Boolean(bSeesA?.connection?.status === "active");

console.log(
  JSON.stringify(
    {
      a,
      b,
      verdict: {
        aHasPartnerForB: Boolean(aSeesB),
        bHasPartnerForA: Boolean(bSeesA),
        aConnectionActive: aSeesB?.connection?.status === "active",
        bConnectionActive: bSeesA?.connection?.status === "active",
        mutuallyLinked: linked,
        aEndpoint: aSeesB?.connection?.endpointUrl ?? null,
        bEndpoint: bSeesA?.connection?.endpointUrl ?? null,
        aLastVerifiedAt: aSeesB?.connection?.lastVerifiedAt ?? null,
        bLastVerifiedAt: bSeesA?.connection?.lastVerifiedAt ?? null,
      },
    },
    null,
    2,
  ),
);
