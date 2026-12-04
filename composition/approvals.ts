// SPDX-License-Identifier: AGPL-3.0-only
import type { Prisma } from "@prisma/client";
import type { Actor } from "@/platform/identity/actor";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { FlowableClient } from "@/platform/workflow/flowable-client";
import {
  canDecideApproval,
  isAdministrator,
  WAREHOUSE_MANAGER_ROLE,
  type Decision,
} from "@/platform/workflow/approval-request";
import { recordDecisionIntent } from "@/platform/workflow/approval-service";
import { DomainError } from "@/platform/kernel/errors";
import { membershipRepository } from "@/composition/system";

function asApprovalActor(actor: Actor) {
  return {
    sub: actor.userId,
    roles: [...actor.roles],
    active: true,
    warehouseIds: [...actor.unitIds],
  };
}

export async function approvalInbox(actor: Actor) {
  const approvalActor = asApprovalActor(actor);
  if (!approvalActor.roles.includes(WAREHOUSE_MANAGER_ROLE) && !isAdministrator(approvalActor)) {
    return [];
  }
  const engine = FlowableClient.fromEnv();
  // Older deployed process versions still use the retired issue_approver group.
  // Authorization comes from the membership and warehouse scope checks below;
  // match tasks by their persisted Flowable IDs across process versions.
  const tasks = await engine.queryTasks();
  const db = getPrismaClient();
  const rows = await db.approvalRequest.findMany({
    where: {
      state: "pending",
      flowableTaskId: {
        in: tasks
          .filter((task) => task.taskDefinitionKey === "approveGoodsIssue")
          .map((task) => task.id),
      },
    },
    include: {
      document: {
        include: {
          lines: { orderBy: { lineNo: "asc" } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const documentIds = rows.map((row) => row.documentId);
  const creatorSubs = [...new Set(rows.map((r) => r.creatorSub))];
  const allLines = rows.flatMap((r) => r.document.lines);
  const warehouseIds = [...new Set(allLines.map((l) => l.warehouseId))];
  const productIds = [...new Set(allLines.map((l) => l.productId))];
  const variantIds = [...new Set(allLines.map((l) => l.productVariantId))];
  const batchIds = [...new Set(allLines.map((l) => l.batchId))];
  const uomIds = [...new Set(allLines.map((l) => l.uomId))];

  const [evidenceRows, memberships, warehouses, products, variants, batches, uoms] =
    await Promise.all([
      documentIds.length
        ? db.traceEvidence.findMany({
            where: { documentId: { in: documentIds }, state: "active" },
            select: { documentId: true, attachmentId: true },
            take: 1000,
          })
        : Promise.resolve([]),
      creatorSubs.length
        ? db.membership.findMany({
            where: { keycloakSub: { in: creatorSubs } },
            select: { keycloakSub: true, displayName: true },
          })
        : Promise.resolve([]),
      warehouseIds.length
        ? db.warehouse.findMany({
            where: { id: { in: warehouseIds } },
            select: { id: true, code: true, name: true },
          })
        : Promise.resolve([]),
      productIds.length
        ? db.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      variantIds.length
        ? db.productVariant.findMany({
            where: { id: { in: variantIds } },
            select: { id: true, sku: true, barcode: true },
          })
        : Promise.resolve([]),
      batchIds.length
        ? db.batch.findMany({
            where: { id: { in: batchIds } },
            select: { id: true, localCode: true },
          })
        : Promise.resolve([]),
      uomIds.length
        ? db.uom.findMany({
            where: { id: { in: uomIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

  const creatorBySub = new Map(memberships.map((m) => [m.keycloakSub, m.displayName]));
  const warehouseById = new Map(warehouses.map((w) => [w.id, `${w.code} · ${w.name}`]));
  const productById = new Map(products.map((p) => [p.id, p.name]));
  const variantById = new Map(variants.map((v) => [v.id, v.sku ?? v.barcode]));
  const batchById = new Map(batches.map((b) => [b.id, b.localCode]));
  const uomById = new Map(uoms.map((u) => [u.id, u.name]));

  const evidenceByDocument = new Map<string, string[]>();
  for (const evidence of evidenceRows) {
    const list = evidenceByDocument.get(evidence.documentId) ?? [];
    list.push(evidence.attachmentId);
    evidenceByDocument.set(evidence.documentId, list);
  }
  const now = Date.now();
  const admin = isAdministrator(approvalActor);
  return rows
    .filter((row) =>
      (admin || row.creatorSub !== actor.userId) &&
      row.document.status === "pending_approval" &&
      canDecideApproval(approvalActor, row.warehouseIds) &&
      tasks.some((task) =>
        task.id === row.flowableTaskId &&
        task.processInstanceId === row.flowableProcessId &&
        task.processDefinitionId === row.flowableDefinitionId))
    .map((row) => ({
      approvalRequestId: row.id,
      documentId: row.documentId,
      documentNumber: row.document.documentNumber,
      documentType: row.document.documentType,
      issuePurpose: row.document.issuePurpose,
      creatorSub: row.creatorSub,
      creatorDisplayName: creatorBySub.get(row.creatorSub) ?? null,
      submittedAt: row.createdAt.toISOString(),
      ageSeconds: Math.max(0, Math.floor((now - row.createdAt.getTime()) / 1000)),
      warehouseIds: row.warehouseIds,
      lineHash: row.lineSnapshotSha256,
      approvalState: row.state,
      processDefinitionVersion: row.flowableDefinitionVersion,
      approvalVersion: row.version,
      evidenceFileIds: evidenceByDocument.get(row.documentId) ?? [],
      linesSummary: row.document.lines.map((l) => ({
        lineNo: l.lineNo,
        warehouseName: warehouseById.get(l.warehouseId) ?? l.warehouseId.slice(0, 8),
        productName: productById.get(l.productId) ?? null,
        variantSku: variantById.get(l.productVariantId) ?? null,
        batchLocalCode: batchById.get(l.batchId) ?? l.batchId.slice(0, 8),
        quantity: l.quantity?.toFixed(3) ?? "0",
        uomName: uomById.get(l.uomId) ?? "",
      })),
    }));
}

export async function decideApproval(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  decision: Decision,
  note: string | undefined,
  expectedVersion: number,
) {
  const row = await tx.approvalRequest.findUnique({ where: { id }, include: { document: true } });
  if (!row) throw new DomainError("APPROVAL_NOT_FOUND", 404);
  if (!canDecideApproval(asApprovalActor(actor), row.warehouseIds)) {
    throw new DomainError("APPROVAL_SCOPE", 403);
  }
  if (row.document.status !== "pending_approval" || row.state !== "pending" || !row.flowableTaskId) {
    throw new DomainError("APPROVAL_NOT_READY", 409);
  }
  if (row.version !== expectedVersion) throw new DomainError("VERSION_CONFLICT", 409);
  const membership = membershipRepository();
  await recordDecisionIntent(
    tx,
    async (sub) => {
      const current = await membership.findBySub(sub);
      return current
        ? {
          sub,
          active: current.status === "active",
          roles: current.roles?.length ? [...current.roles] : [current.role],
          warehouseIds: current.warehouseIds,
        }
        : null;
    },
    {
      approvalRequestId: id,
      actorSub: actor.userId,
      decision,
      reason: note,
      flowableTaskId: row.flowableTaskId,
      expectedVersion,
    },
  );
  return {
    approvalRequestId: id,
    state: "decision_pending" as const,
    decision: decision === "approved" ? "approve" : "reject",
  };
}
