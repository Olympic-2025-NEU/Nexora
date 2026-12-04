// SPDX-License-Identifier: AGPL-3.0-only
import { randomUUID } from "node:crypto";
import { Decimal } from "@prisma/client/runtime/library";
import type { Prisma } from "@prisma/client";
import type { Actor } from "@/platform/identity/actor";
import type { OutboxEventInput } from "@/platform/outbox/message";
import { DomainError } from "@/platform/kernel/errors";
import { FederationContractError, validateFederationEnvelope } from "@/contracts/events/federation";
import { safeErrorCode } from "@/platform/observability/diagnostics";
import { applyDocumentAction, InvalidTransitionError } from "../domain/document";
import { createTradingRepos } from "../infrastructure/prisma-repos";

type Context = { tx: Prisma.TransactionClient; actor: Actor; requestId: string; emit(event: OutboxEventInput): void };
export type TransferPorts = { audit(tx: Prisma.TransactionClient, input: { actorSub: string; action: string; id: string;
  requestId: string; before?: string; after: string; version: number }): Promise<void>;
  transferEvent(input: { id: string; linkedIssueId: string; destinationPartnerId: string;
    version: number; correlationId: string; occurredAt: string;
    lines: { sourceLineId: string; batchId: string; originLot: { issuerInstanceId: string; lotId: string };
      quantity: string; unit: "EA" | "KG" | "L" }[] }): OutboxEventInput[] };

export function createTransferService(ports: TransferPorts, instanceId: string) {
  if (!instanceId?.trim()) throw new Error("NEXORA_ISSUER_INSTANCE_ID is required");
  const scope = (ctx: Context, warehouseId: string) => {
    if (!ctx.actor.roles.includes("administrator") && !ctx.actor.unitIds.includes(warehouseId)) {
      throw new DomainError("WAREHOUSE_SCOPE_REQUIRED", 403);
    }
  };
  const partner = async (ctx: Context, id: string, confirming = false) => {
    const row = await ctx.tx.partner.findUnique({
      where: { id },
      include: { connection: { select: { status: true } } },
    });
    if (!row) throw new DomainError("PARTNER_NOT_FOUND", 422);
    if (row.status !== "active") throw new DomainError("PARTNER_INACTIVE", confirming ? 409 : 422);
    if (!row.issuerInstanceId.trim()) throw new DomainError("PARTNER_NOT_FEDERATED", 422);
    if (row.issuerInstanceId === instanceId) throw new DomainError("PARTNER_SELF_TRANSFER", 422);
    if (confirming && row.connection?.status !== "active") {
      throw new DomainError("PARTNER_LINK_NOT_ACTIVE", 409);
    }
    return row;
  };
  const view = async (ctx: Context, id: string) => {
    const doc = await createTradingRepos(ctx.tx).getAggregate(id);
    if (!doc || doc.documentType !== "partner_transfer" || !doc.transferDetail) {
      throw new DomainError("DOCUMENT_NOT_FOUND", 404);
    }
    if (!doc.lines.length && !ctx.actor.roles.includes("administrator") && doc.createdBySub !== ctx.actor.userId) {
      throw new DomainError("WAREHOUSE_SCOPE_REQUIRED", 403);
    }
    doc.lines.forEach((line) => scope(ctx, line.warehouseId));
    const [issue, destination, announcement, receipt] = await Promise.all([
      ctx.tx.document.findUnique({ where: { id: doc.transferDetail.linkedIssueId }, select: { documentNumber: true } }),
      ctx.tx.partner.findUnique({ where: { id: doc.transferDetail.destinationPartnerId },
        select: { issuerInstanceId: true, displayName: true } }),
      ctx.tx.outboxMessage.findFirst({ where: { aggregateId: id, eventType: "transfer.announced.v1" } }),
      ctx.tx.businessReceipt.findUnique({ where: { transferId: id }, include: { lines: true } }),
    ]);
    return { id, documentNumber: doc.documentNumber, status: doc.status, version: doc.version,
      createdAt: doc.createdAt.toISOString(), confirmedAt: doc.confirmedAt?.toISOString() ?? null,
      note: doc.note, linkedIssueId: doc.transferDetail.linkedIssueId, linkedIssueNumber: issue?.documentNumber,
      destinationPartnerId: doc.transferDetail.destinationPartnerId,
      destinationPartnerName: destination?.displayName, recipientInstanceId: destination?.issuerInstanceId,
      deliveryState: doc.transferDetail.deliveryState,
      businessReceipt: receipt ? { receivedAt: receipt.receivedAt.toISOString(),
        sourceReceivingId: receipt.sourceReceivingId, sentQuantity: receipt.sentQuantity.toFixed(3),
        actualQuantity: receipt.actualQuantity.toFixed(3),
        discrepancyQuantity: receipt.discrepancyQuantity.toFixed(3),
        discrepancyReason: receipt.discrepancyReason,
        lines: receipt.lines.map((line) => ({ sourceLineId: line.sourceLineId,
          receiverBatchId: line.receiverBatchId, sentQuantity: line.sentQuantity.toFixed(3),
          actualQuantity: line.actualQuantity.toFixed(3), unit: line.unit })) } : null,
      announcement: announcement ? { id: announcement.id,
        messageId: (announcement.payload as { messageId: string }).messageId,
        status: announcement.status, attempts: announcement.attemptCount,
        nextAttemptAt: announcement.nextAttemptAt.toISOString(),
        technicalAckAt: doc.transferDetail.technicalAckAt?.toISOString() ?? null,
        lastError: safeErrorCode(announcement.lastErrorCode) } : null,
      lines: doc.lines.map((line) => ({ id: line.id, lineNo: line.lineNo, warehouseId: line.warehouseId,
        batchId: line.batchId, productVariantId: line.productVariantId, productId: line.productId,
        quantity: line.quantity?.toFixed(3), uomId: line.uomId, sourceIssueLineId: line.sourceIssueLineId })) };
  };
  const translate = (error: unknown): never => {
    if (error instanceof InvalidTransitionError) throw new DomainError(error.code, error.httpStatus);
    throw error;
  };
  return {
    view,
    async forIssue(ctx: Context, linkedIssueId: string) {
      const existing = await ctx.tx.transferDetail.findFirst({
        where: { linkedIssueId, document: { status: { not: "cancelled" } } },
        select: { documentId: true },
      });
      return existing ? view(ctx, existing.documentId) : null;
    },
    async options(ctx: Context) {
      const issues = await ctx.tx.document.findMany({ where: { documentType: "goods_issue", status: "confirmed",
        issuePurpose: "partner_transfer", transferIssues: { none: { document: { status: { not: "cancelled" } } } },
        ...(ctx.actor.roles.includes("administrator") ? {} : { lines: { some: {}, every: { warehouseId: { in: [...ctx.actor.unitIds] } } } }) },
      select: { id: true, documentNumber: true }, orderBy: { createdAt: "desc" }, take: 100 });
      const partners = await ctx.tx.partner.findMany({
        where: {
          status: "active",
          issuerInstanceId: { notIn: ["", instanceId] },
          connection: { status: "active" },
        },
        select: { id: true, displayName: true, issuerInstanceId: true },
        take: 100,
      });
      return { issues, partners };
    },
    async list(ctx: Context) {
      const page = await createTradingRepos(ctx.tx).list({ type: "partner_transfer", limit: 20,
        ...(ctx.actor.roles.includes("administrator") ? {} : { warehouseIds: ctx.actor.unitIds, creatorSub: ctx.actor.userId }) });
      return { items: await Promise.all(page.items.map((doc) => view(ctx, doc.id))), nextCursorId: page.nextCursorId };
    },
    async create(ctx: Context, input: { linkedIssueId: string; destinationPartnerId: string; note?: string }) {
      const repo = createTradingRepos(ctx.tx);
      await repo.lockDocument(input.linkedIssueId);
      const issue = await repo.getAggregate(input.linkedIssueId);
      if (!issue || issue.documentType !== "goods_issue") throw new DomainError("ISSUE_NOT_FOUND", 422);
      if (issue.issuePurpose !== "partner_transfer") throw new DomainError("ISSUE_WRONG_PURPOSE", 422);
      if (issue.status !== "confirmed") throw new DomainError("ISSUE_NOT_CONFIRMED", 409);
      issue.lines.forEach((line) => scope(ctx, line.warehouseId));
      if (await ctx.tx.transferDetail.findFirst({ where: { linkedIssueId: issue.id,
        document: { status: { not: "cancelled" } } } })) throw new DomainError("TRANSFER_ALREADY_EXISTS", 409);
      await partner(ctx, input.destinationPartnerId);
      const id = randomUUID();
      await repo.createDocument({ id, documentType: "partner_transfer", createdBySub: ctx.actor.userId,
        correlationId: ctx.requestId, note: input.note });
      await repo.attachDetail({ type: "partner_transfer", data: { documentId: id,
        linkedIssueId: issue.id, destinationPartnerId: input.destinationPartnerId } });
      await repo.createLines(id, issue.lines.map((line) => ({ id: randomUUID(), lineNo: line.lineNo,
        warehouseId: line.warehouseId, productVariantId: line.productVariantId, productId: line.productId,
        batchId: line.batchId, quantity: line.quantity!, uomId: line.uomId, sourceIssueLineId: line.id })));
      await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: "trading.transfer.create", id,
        requestId: ctx.requestId, after: "draft", version: 1 });
      return view(ctx, id);
    },
    async cancel(ctx: Context, id: string, version: number) {
      const repo = createTradingRepos(ctx.tx);
      await repo.lockDocument(id);
      const doc = await repo.getAggregate(id);
      if (!doc || doc.documentType !== "partner_transfer" || !doc.transferDetail) throw new DomainError("DOCUMENT_NOT_FOUND", 404);
      if (doc.version !== version) throw new DomainError("VERSION_CONFLICT", 409);
      try { applyDocumentAction({ type: "partner_transfer", status: doc.status as "draft", action: "cancel" }); }
      catch (error) { translate(error); }
      doc.lines.forEach((line) => scope(ctx, line.warehouseId));
      const updated = await repo.transition(id, doc.status, version, "cancelled", ctx.actor.userId);
      if (!updated) throw new DomainError("VERSION_CONFLICT", 409);
      await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: "trading.transfer.cancel", id,
        requestId: ctx.requestId, before: doc.status, after: "cancelled", version: updated.version });
      return { id, status: "cancelled", version: updated.version };
    },
    async confirm(ctx: Context, id: string, version: number) {
      const repo = createTradingRepos(ctx.tx);
      await repo.lockDocument(id);
      const doc = await repo.getAggregate(id);
      if (!doc || doc.documentType !== "partner_transfer" || !doc.transferDetail) throw new DomainError("DOCUMENT_NOT_FOUND", 404);
      await repo.lockDocument(doc.transferDetail.linkedIssueId);
      if (doc.version !== version) throw new DomainError("VERSION_CONFLICT", 409);
      try { applyDocumentAction({ type: "partner_transfer", status: doc.status as "draft", action: "confirm" }); }
      catch (error) { translate(error); }
      const issue = await repo.getAggregate(doc.transferDetail.linkedIssueId);
      if (!issue || issue.status !== "confirmed") throw new DomainError("ISSUE_NOT_CONFIRMED", 409);
      const destination = await partner(ctx, doc.transferDetail.destinationPartnerId, true);
      if (issue.lines.length !== doc.lines.length || issue.lines.length === 0 ||
          doc.lines.some((line) => { const source = issue.lines.find((item) => item.id === line.sourceIssueLineId);
            return !source || source.lineNo !== line.lineNo || source.warehouseId !== line.warehouseId ||
              source.batchId !== line.batchId || source.productVariantId !== line.productVariantId ||
              source.productId !== line.productId || source.uomId !== line.uomId ||
              !line.quantity || !source.quantity || !line.quantity.eq(source.quantity); })) {
        throw new DomainError("TRANSFER_LINE_MISMATCH", 409);
      }
      doc.lines.forEach((line) => scope(ctx, line.warehouseId));
      const updated = await repo.transition(id, doc.status, version, "confirmed", ctx.actor.userId);
      if (!updated) throw new DomainError("VERSION_CONFLICT", 409);
      const uoms = await ctx.tx.uom.findMany({ where: { id: { in: doc.lines.map((line) => line.uomId) } } });
      const batches = await ctx.tx.batch.findMany({ where: { id: { in: doc.lines.map((line) => line.batchId) } },
        select: { id: true, originIssuerInstanceId: true, originLotId: true, inboundSourceKey: true } });
      const products = await ctx.tx.product.findMany({
        where: { id: { in: [...new Set(doc.lines.map((line) => line.productId))] } },
        select: { id: true, name: true },
      });
      const variants = await ctx.tx.productVariant.findMany({
        where: { id: { in: [...new Set(doc.lines.map((line) => line.productVariantId))] } },
        select: { id: true, productId: true, sku: true },
      });
      const lots = doc.lines.map((line) => {
        const unit = ({ count: "EA", mass: "KG", volume: "L" } as const)[uoms.find((row) => row.id === line.uomId)?.kind as "count" | "mass" | "volume"];
        if (!unit) throw new DomainError("UOM_KIND_INVALID", 422);
        const batch = batches.find((row) => row.id === line.batchId);
        if (!batch) throw new DomainError("BATCH_NOT_FOUND", 422);
        const product = products.find((row) => row.id === line.productId);
        if (!product?.name.trim()) throw new DomainError("PRODUCT_NOT_FOUND", 422);
        const variant = variants.find((row) => row.id === line.productVariantId);
        return { sourceLineId: line.id,
          originLot: { issuerInstanceId: batch.originIssuerInstanceId, lotId: batch.originLotId },
          senderBatch: { instanceId, batchId: line.batchId },
          product: { instanceId, productId: line.productId },
          productSnapshot: { name: product.name.trim().slice(0, 200), sku: variant?.sku?.trim().slice(0, 64) || null },
          quantity: line.quantity!.toFixed(), unit };
      });
      const mapped = await ctx.tx.identityMapping.findMany({ where: {
        localBatchId: { in: issue.lines.map((line) => line.batchId) } }, select: { localBatchId: true } });
      const mappedBatchIds = new Set(mapped.map((row) => row.localBatchId));
      const localReceipts = mappedBatchIds.size ? await ctx.tx.documentLine.findMany({ where: {
        batchId: { in: [...mappedBatchIds] },
        document: { documentType: "goods_receipt", status: "confirmed" },
      }, select: { batchId: true } }) : [];
      const locallyReceivedBatchIds = new Set(localReceipts.map((row) => row.batchId));
      const allocations = await ctx.tx.issueSourceAllocation.findMany({
        where: { issueLineId: { in: issue.lines.map((line) => line.id) } },
        include: { sourceLine: { include: { document: { include: { receivingDetail: true } } } } },
      });
      const importedIssueLines = issue.lines.filter((line) => {
        const batch = batches.find((row) => row.id === line.batchId);
        if (batch?.inboundSourceKey) return true;
        const selected = allocations.filter((row) => row.issueLineId === line.id);
        if (selected.some((row) => row.sourceLine.document.documentType === "receiving_confirmation")) return true;
        if (selected.some((row) => row.sourceLine.document.documentType === "goods_receipt")) return false;
        return mappedBatchIds.has(line.batchId) && !locallyReceivedBatchIds.has(line.batchId);
      });
      const inboundIds = new Set<string>();
      const inboundByIssueLine = new Map<string, string>();
      for (const line of importedIssueLines) {
        const selected = allocations.filter((row) => row.issueLineId === line.id);
        if (!line.quantity || !selected.length ||
            !selected.reduce((sum, row) => sum.add(row.quantity), new Decimal(0)).eq(line.quantity))
          throw new DomainError("FEDERATION_SOURCE_ALLOCATION_REQUIRED", 422);
        const sourceMessages = new Set<string>();
        for (const row of selected) {
          const receipt = row.sourceLine.document;
          if (receipt.status !== "confirmed" || receipt.documentType !== "receiving_confirmation" ||
              row.sourceLine.batchId !== line.batchId ||
              !receipt.receivingDetail?.inboundMessageId)
            throw new DomainError("FEDERATION_SOURCE_ALLOCATION_INVALID", 422);
          inboundIds.add(receipt.receivingDetail.inboundMessageId);
          sourceMessages.add(receipt.receivingDetail.inboundMessageId);
        }
        if (sourceMessages.size !== 1) throw new DomainError("FEDERATION_SOURCE_ALLOCATION_INVALID", 422);
        inboundByIssueLine.set(line.id, [...sourceMessages][0]!);
      }
      const upstreamInbox = inboundIds.size ? await ctx.tx.inboxMessage.findMany({
        where: { messageId: { in: [...inboundIds] }, eventType: "transfer.announced.v1" },
        select: { id: true, issuerInstanceId: true, messageId: true, eventId: true, payload: true } }) : [];
      if (upstreamInbox.length !== inboundIds.size)
        throw new DomainError("FEDERATION_SOURCE_INBOX_MISSING", 422);
      const inboxById = new Map(upstreamInbox.map((row) => [row.messageId, row]));
      const mappings = upstreamInbox.length ? await ctx.tx.identityMapping.findMany({ where: {
        sourceMessageId: { in: upstreamInbox.map((row) => row.id) },
        localBatchId: { in: issue.lines.map((line) => line.batchId) },
      }, select: { sourceMessageId: true, sourceLineId: true, localBatchId: true } }) : [];
      const organization = await ctx.tx.organization.findUnique({ where: { singletonSlot: 1 },
        select: { name: true } });
      const upstreamPartners = upstreamInbox.length ? await ctx.tx.partner.findMany({ where: {
        issuerInstanceId: { in: upstreamInbox.map((row) => row.issuerInstanceId) },
      }, select: { issuerInstanceId: true, displayName: true } }) : [];
      const upstreamNames = new Map(upstreamPartners.map((row) =>
        [row.issuerInstanceId, row.displayName]));
      const upstreamReferences = upstreamInbox.map((row) => ({ issuerInstanceId: row.issuerInstanceId,
        messageId: row.messageId, eventId: row.eventId })).sort((a, b) =>
        a.issuerInstanceId.localeCompare(b.issuerInstanceId) || a.messageId.localeCompare(b.messageId));
      const occurredAt = updated.confirmedAt!.toISOString();
      const forwardedLots = lots.map((lot, index) => {
        const issueLineId = doc.lines[index]!.sourceIssueLineId!;
        const inboundId = inboundByIssueLine.get(issueLineId);
        let prior: Array<{ issuerInstanceId: string; organizationName: string;
          transferId: string; occurredAt: string }> = [];
        let complete = true;
        if (inboundId) {
          const inbox = inboxById.get(inboundId)!;
          const source = inbox.payload as { occurredAt: string; sourceDocument: { id: string };
            lots: Array<{ sourceLineId: string; originLot: { issuerInstanceId: string; lotId: string };
              custodyTrail?: typeof prior; custodyTrailComplete?: boolean }> };
          const matching = mappings.filter((row) => row.sourceMessageId === inbox.id &&
            row.localBatchId === lot.senderBatch.batchId);
          if (matching.length !== 1 || !matching[0]!.sourceLineId)
            throw new DomainError("FEDERATION_SOURCE_ALLOCATION_INVALID", 422);
          const sourceLot = source.lots.find((row) => row.sourceLineId === matching[0]!.sourceLineId);
          if (!sourceLot || sourceLot.originLot.issuerInstanceId !== lot.originLot.issuerInstanceId ||
              sourceLot.originLot.lotId !== lot.originLot.lotId)
            throw new DomainError("FEDERATION_SOURCE_ALLOCATION_INVALID", 422);
          prior = sourceLot.custodyTrail ?? [{ issuerInstanceId: inbox.issuerInstanceId,
            organizationName: upstreamNames.get(inbox.issuerInstanceId) ?? inbox.issuerInstanceId,
            transferId: source.sourceDocument.id, occurredAt: source.occurredAt }];
          complete = sourceLot.custodyTrail
            ? sourceLot.custodyTrailComplete !== false
            : inbox.issuerInstanceId === lot.originLot.issuerInstanceId;
        } else if (lot.originLot.issuerInstanceId !== instanceId) {
          complete = false;
        }
        if (prior.length >= 100) throw new DomainError("TRACE_SUMMARY_TOO_LARGE", 422);
        return { ...lot, custodyTrail: [...prior, { issuerInstanceId: instanceId,
          organizationName: organization?.name?.trim().slice(0, 200) || instanceId,
          transferId: id, occurredAt }], custodyTrailComplete: complete };
      });
      const payload = { schemaVersion: "1.0", messageId: randomUUID(), eventId: randomUUID(),
        eventType: "transfer.announced.v1", issuerInstanceId: instanceId,
        recipientInstanceId: destination.issuerInstanceId, occurredAt, publishedAt: occurredAt,
        correlationId: doc.correlationId, causationId: issue.id,
        sourceDocument: { type: "partner_transfer", id, version: updated.version }, lots: forwardedLots,
        upstreamReferences, evidence: [], sharingPolicyVersion: "v1",
        linkedIssueId: issue.id, sentQuantity: doc.lines.reduce((sum, line) => sum.add(line.quantity!), new Decimal(0)).toFixed() };
      try { validateFederationEnvelope(JSON.stringify(payload)); }
      catch (error) {
        if (error instanceof FederationContractError) throw new DomainError(error.code, error.status);
        throw error;
      }
      ctx.emit({ aggregateType: "document", aggregateId: id, aggregateVersion: updated.version,
        eventType: "transfer.announced.v1", schemaVersion: "1", payload,
        destination: "federation", correlationId: doc.correlationId });
      for (const event of ports.transferEvent({ id, linkedIssueId: issue.id,
        destinationPartnerId: destination.id, version: updated.version,
        correlationId: doc.correlationId, occurredAt,
        lines: doc.lines.map((line, index) => ({ sourceLineId: line.sourceIssueLineId!,
          batchId: lots[index]!.senderBatch.batchId, originLot: lots[index]!.originLot,
          quantity: lots[index]!.quantity, unit: lots[index]!.unit })) })) ctx.emit(event);
      await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: "trading.transfer.confirm", id,
        requestId: ctx.requestId, before: doc.status, after: "confirmed", version: updated.version });
      return { id, status: "confirmed", version: updated.version, confirmedAt: occurredAt, movementIds: [] };
    },
  };
}
