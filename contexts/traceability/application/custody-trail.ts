// SPDX-License-Identifier: AGPL-3.0-only
import type { PrismaClient } from "@prisma/client";

export type CustodyHop = {
  issuerInstanceId: string;
  organizationName: string;
  transferId: string;
  occurredAt: string;
};

/** Read the exact upstream lot line carried by the partner transfer. */
export async function loadCustodyTrail(db: PrismaClient, batchId: string) {
  const mappings = await db.identityMapping.findMany({
    where: { localBatchId: batchId, sourceMessage: { eventType: "transfer.announced.v1" } },
    include: { sourceMessage: { select: { issuerInstanceId: true, payload: true } } },
    take: 2,
  });
  const empty = { hops: [] as CustodyHop[], complete: false };
  if (mappings.length !== 1 || !mappings[0]?.sourceLineId) return empty;

  const mapping = mappings[0];
  const payload = mapping.sourceMessage.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return empty;
  const source = payload as Record<string, unknown>;
  const document = source.sourceDocument;
  if (!document || typeof document !== "object" || Array.isArray(document) ||
      !Array.isArray(source.lots)) return empty;
  const documentId = (document as Record<string, unknown>).id;
  const lot = source.lots.find((candidate) => candidate && typeof candidate === "object" &&
    !Array.isArray(candidate) && candidate.sourceLineId === mapping.sourceLineId);
  if (!lot || !Array.isArray(lot.custodyTrail) || !lot.custodyTrail.length ||
      lot.custodyTrail.length > 100) return empty;
  const origin = lot.originLot;
  if (!origin || origin.issuerInstanceId !== mapping.originIssuerInstanceId ||
      origin.lotId !== mapping.originLotId) return empty;
  const hops: unknown[] = lot.custodyTrail;
  if (hops.some((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return true;
    const hop = value as Record<string, unknown>;
    return typeof hop.issuerInstanceId !== "string" || !hop.issuerInstanceId ||
      typeof hop.organizationName !== "string" || !hop.organizationName.trim() ||
      hop.organizationName.length > 200 || typeof hop.transferId !== "string" ||
      typeof hop.occurredAt !== "string" || !Number.isFinite(Date.parse(hop.occurredAt));
  })) return empty;
  const last = hops.at(-1) as CustodyHop;
  if (last.issuerInstanceId !== mapping.sourceMessage.issuerInstanceId ||
      last.transferId !== documentId) return empty;
  return { hops: hops as CustodyHop[], complete: lot.custodyTrailComplete !== false };
}
