// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import canonicalize from "canonicalize";
import { DomainError } from "@/platform/kernel/errors";
import { safePublicPassport } from "@/contexts/traceability/application/qr-token";
import { loadCustodyTrail } from "@/contexts/traceability/application/custody-trail";
import {
  persistIncidentEvidence,
  prepareIncidentEvidenceFiles,
} from "./incident-evidence";

const sha = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

type SnapshotLine = {
  invoiceItemId: string;
  productName: string;
  quantity: string;
  uomName: string;
  batchPublicCode: string;
  originSummary?: string;
  expiresOn?: string;
};

type Snapshot = {
  orderNumber: string;
  soldAt: string;
  orgDisplayName: string;
  lines: SnapshotLine[];
};

function asSnapshot(value: unknown): Snapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.orderNumber !== "string" || typeof row.soldAt !== "string"
    || typeof row.orgDisplayName !== "string" || !Array.isArray(row.lines)) return null;
  return value as Snapshot;
}

function maskOrderNumber(value: string): string {
  if (value.length <= 4) return "****";
  return `${value.slice(0, 2)}…${value.slice(-2)}`;
}

function safetyStatus(quality: string | undefined): "normal" | "investigating" | "quarantined" | "recalled" {
  if (quality === "recalled") return "recalled";
  if (quality === "quarantined" || quality === "restricted") return "quarantined";
  if (quality === "inspect") return "investigating";
  return "normal";
}

export async function getPublicInvoiceTrace(db: PrismaClient, rawToken: string) {
  if (!rawToken || rawToken.length < 32 || rawToken.length > 128) return null;
  const token = await db.orderTraceToken.findUnique({ where: { tokenHash: sha(rawToken) } });
  if (!token || token.status !== "active") return null;
  const snapshot = asSnapshot(token.snapshotJson);
  if (!snapshot) return null;

  const itemIds = snapshot.lines.map((line) => line.invoiceItemId).filter(Boolean);
  const lots = itemIds.length
    ? await db.salesOrderLineLot.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, batchId: true, quantity: true },
    })
    : [];
  const batchIds = [...new Set(lots.map((lot) => lot.batchId))];
  const batches = batchIds.length
    ? await db.batch.findMany({
      where: { id: { in: batchIds } },
      select: { id: true, qualityStatus: true, originIssuerInstanceId: true,
        inboundSourceKey: true,
        passportProjection: true },
    })
    : [];
  const [organization, custodyTrails, tokenIncidents] = await Promise.all([
    db.organization.findUnique({ where: { singletonSlot: 1 },
      select: { instanceId: true, name: true } }),
    Promise.all(batchIds.map((batchId) => loadCustodyTrail(db, batchId))),
    db.lotIncident.findMany({
      where: { orderTraceTokenId: token.id },
      orderBy: { createdAt: "desc" },
      select: {
        invoiceItemId: true,
        incidentCode: true,
        status: true,
        updatedAt: true,
      },
    }),
  ]);
  const custodyByBatch = new Map(batchIds.map((batchId, index) =>
    [batchId, custodyTrails[index]!] as const));
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  const policies = batchIds.length ? await db.passportPolicy.findMany({ where: {
    batchId: { in: batchIds }, state: "approved", timelineVisibility: "public" },
    select: { batchId: true, policyVersion: true } }) : [];
  const policyByBatch = new Map(policies.map((policy) => [policy.batchId, policy]));
  const lotByItem = new Map(lots.map((lot) => [lot.id, lot]));
  const qualityByBatch = new Map(batches.map((batch) => [batch.id, batch.qualityStatus]));
  const latestReportByItem = new Map<string, {
    code: string;
    status: "submitted" | "investigating" | "resolved" | "rejected";
    updatedAt: string;
  }>();
  for (const incident of tokenIncidents) {
    if (latestReportByItem.has(incident.invoiceItemId)) continue;
    const status = incident.status;
    if (status !== "submitted" && status !== "investigating"
      && status !== "resolved" && status !== "rejected") continue;
    latestReportByItem.set(incident.invoiceItemId, {
      code: incident.incidentCode,
      status,
      updatedAt: incident.updatedAt.toISOString(),
    });
  }
  const publicJourneyByBatch = new Map(batches.flatMap((batch) => {
    const projection = batch.passportProjection;
    const policy = policyByBatch.get(batch.id);
    if (!projection || projection.state !== "active" ||
        projection.policyVersion !== `v${policy?.policyVersion}` ||
        !safePublicPassport(projection.publicPayload) ||
        sha(canonicalize(projection.publicPayload)!) !== projection.checksumHex) return [];
    return [[batch.id, { state: projection.publicPayload.verificationState,
      gaps: projection.publicPayload.gaps,
      steps: projection.publicPayload.timeline.map((step) => ({ type: step.type,
        occurredAt: step.occurredAt, verificationState: step.verificationState })) }]] as const;
  }));

  const lines = snapshot.lines.map((line) => {
    const lot = lotByItem.get(line.invoiceItemId);
    const quality = lot ? qualityByBatch.get(lot.batchId) : undefined;
    const batch = lot ? batchById.get(lot.batchId) : undefined;
    const custody = lot ? custodyByBatch.get(lot.batchId) : undefined;
    const localOrigin = Boolean(batch && !batch.inboundSourceKey && organization &&
      batch.originIssuerInstanceId === organization.instanceId);
    return {
      lineKey: line.invoiceItemId,
      productName: line.productName,
      publicLotCode: line.batchPublicCode,
      quantity: line.quantity,
      unit: line.uomName,
      originSummary: null,
      expiresOn: line.expiresOn ?? null,
      safetyStatus: safetyStatus(quality),
      report: latestReportByItem.get(line.invoiceItemId) ?? null,
      batchId: lot?.batchId ?? null,
      journey: lot ? publicJourneyByBatch.get(lot.batchId) ?? null : null,
      custodyRoute: batch ? [...(custody?.hops.map((hop) => hop.organizationName) ?? []),
        organization?.name ?? snapshot.orgDisplayName] : [],
      custodyTrailComplete: custody?.hops.length ? custody.complete : localOrigin,
    };
  });

  return {
    enterprise: { displayName: snapshot.orgDisplayName, logoUrl: null as string | null },
    order: {
      publicRef: maskOrderNumber(snapshot.orderNumber),
      fulfilledAt: snapshot.soldAt,
    },
    lines,
    asOf: new Date().toISOString(),
    tokenId: token.id,
    orderId: token.orderId,
  };
}

export type PublicIncidentInput = {
  lineKey: string;
  issueType: "damaged" | "expired" | "packaging_quantity" | "counterfeit_suspect" | "other";
  affectedQuantity: string;
  description: string;
  reporterName: string;
  reporterContact: string;
};

const ISSUE_TYPES = new Set([
  "damaged", "expired", "packaging_quantity", "counterfeit_suspect", "other",
]);

function parseQty(value: string): bigint {
  if (!/^[0-9]+(?:\.[0-9]{1,3})?$/.test(value)) throw new DomainError("INCIDENT_QUANTITY_INVALID", 422);
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * BigInt(1000) + BigInt(fraction.padEnd(3, "0").slice(0, 3));
}

export async function submitPublicLotIncident(
  db: PrismaClient,
  rawToken: string,
  input: PublicIncidentInput,
  evidenceFiles: { name: string; bytes: Buffer }[] = [],
) {
  const portal = await getPublicInvoiceTrace(db, rawToken);
  if (!portal) throw new DomainError("NOT_FOUND", 404);
  if (!ISSUE_TYPES.has(input.issueType)) throw new DomainError("INCIDENT_TYPE_INVALID", 422);
  const description = input.description.trim().slice(0, 1000);
  const reporterName = input.reporterName.trim().slice(0, 120);
  const reporterContact = input.reporterContact.trim().slice(0, 120);
  if (!description || !reporterName || !reporterContact) {
    throw new DomainError("INCIDENT_FIELDS_REQUIRED", 422);
  }
  const line = portal.lines.find((row) => row.lineKey === input.lineKey);
  if (!line || !line.batchId) throw new DomainError("INCIDENT_LINE_INVALID", 422);
  const purchased = parseQty(line.quantity);
  const affected = parseQty(input.affectedQuantity);
  if (affected < BigInt(1) || affected > purchased) {
    throw new DomainError("INCIDENT_QUANTITY_INVALID", 422);
  }

  const prior = await db.lotIncident.count({
    where: { invoiceItemId: input.lineKey, orderTraceTokenId: portal.tokenId },
  });
  if (prior >= 3) throw new DomainError("INCIDENT_SUBMIT_LIMIT", 429);

  const prepared = prepareIncidentEvidenceFiles(evidenceFiles);

  const year = new Date().getUTCFullYear();
  const seq = await db.lotIncident.count({
    where: { incidentCode: { startsWith: `INC-${year}-` } },
  });
  const incidentCode = `INC-${year}-${String(seq + 1).padStart(4, "0")}`;
  const id = randomUUID();
  const row = await db.lotIncident.create({
    data: {
      id,
      incidentCode,
      orderTraceTokenId: portal.tokenId,
      orderId: portal.orderId,
      invoiceItemId: input.lineKey,
      batchId: line.batchId,
      issueType: input.issueType,
      affectedQuantity: input.affectedQuantity,
      description,
      reporterName,
      reporterContact,
      status: "submitted",
    },
  });

  const saved = await persistIncidentEvidence(id, prepared);
  if (saved.length > 0) {
    await db.lotIncidentEvidence.createMany({
      data: saved.map((item) => ({
        id: item.id,
        incidentId: id,
        filePath: item.filePath,
        fileType: item.fileType,
        checksumSha256: item.checksumSha256,
      })),
    });
  }

  return {
    incidentCode: row.incidentCode,
    status: row.status,
    id: row.id,
    evidenceCount: saved.length,
  };
}

export async function listLotIncidents(
  db: PrismaClient,
  filter: { status?: string; batchId?: string; limit?: number },
) {
  return db.lotIncident.findMany({
    where: {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.batchId ? { batchId: filter.batchId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(filter.limit ?? 50, 100),
  });
}

export async function updateLotIncidentStatus(
  db: PrismaClient,
  id: string,
  input: {
    status: "investigating" | "resolved" | "rejected";
    resolutionNote?: string;
    actorSub: string;
    quarantineBatch?: boolean;
    recallBatch?: boolean;
  },
) {
  const row = await db.lotIncident.findUnique({ where: { id } });
  if (!row) throw new DomainError("INCIDENT_NOT_FOUND", 404);
  if (!["submitted", "investigating"].includes(row.status) && input.status !== "resolved") {
    throw new DomainError("VERSION_CONFLICT", 409);
  }
  const updated = await db.lotIncident.update({
    where: { id },
    data: {
      status: input.status,
      resolutionNote: input.resolutionNote?.trim().slice(0, 1000) || null,
      resolvedBySub: ["resolved", "rejected"].includes(input.status) ? input.actorSub : row.resolvedBySub,
      updatedAt: new Date(),
    },
  });

  if (input.quarantineBatch || input.recallBatch) {
    const next = input.recallBatch ? "recalled" : "quarantined";
    const batch = await db.batch.findUnique({ where: { id: row.batchId } });
    if (batch) {
      await db.batch.update({
        where: { id: batch.id },
        data: { qualityStatus: next, updatedAt: new Date() },
      });
      await db.lotStatusAudit.create({
        data: {
          id: randomUUID(),
          batchId: batch.id,
          previousStatus: batch.qualityStatus,
          newStatus: next,
          reason: input.resolutionNote?.trim() || `incident ${row.incidentCode}`,
          triggeredByIncidentId: row.id,
          changedBySub: input.actorSub,
        },
      });
    }
  }
  return updated;
}

export async function countDistinctOrderIncidentsForBatch(db: PrismaClient, batchId: string) {
  const rows = await db.lotIncident.findMany({
    where: {
      batchId,
      status: { in: ["submitted", "investigating", "resolved"] },
    },
    select: { orderId: true },
  });
  return new Set(rows.map((row) => row.orderId)).size;
}
