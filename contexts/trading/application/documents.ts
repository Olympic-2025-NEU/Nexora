// SPDX-License-Identifier: AGPL-3.0-only
import { randomUUID } from "node:crypto";
import { Decimal } from "@prisma/client/runtime/library";
import type { Prisma } from "@prisma/client";
import type { Actor } from "@/platform/identity/actor";
import type { OutboxEventInput } from "@/platform/outbox/message";
import { DomainError } from "@/platform/kernel/errors";
import { InvalidTransitionError, applyDocumentAction, type DocumentStatus } from "../domain/document";
import { createTradingRepos } from "../infrastructure/prisma-repos";
import { aggregateDemand, checkCorrection, checkLines, checkTransition } from "./checklist";
import { convertToStock } from "./uom-conversion";

export type TradingKind = "goods_receipt" | "goods_issue";
export type LineInput = { warehouseId: string; productVariantId: string; batchId: string;
  quantity: string; uomId: string; sources?: { sourceLineId: string; quantity: string }[] };
export type DocumentInput = { lines: LineInput[]; note?: string; purpose?: "partner_transfer" | "sale" | "other";
  correctionOfDocumentId?: string; correctionReason?: string; localSupplierId?: string | null };
type Context = { tx: Prisma.TransactionClient; actor: Actor; requestId: string; emit(event: OutboxEventInput): void };
export type TradingPorts = {
  adjust(tx: Prisma.TransactionClient, input: { warehouseId: string; batchId: string; productId: string;
    productVariantId: string; sourceLineId: string; kind: "receipt" | "issue" | "receiving"; delta: Decimal;
    actorSub: string; correlationId: string }): Promise<{ movement: { id: string } }>;
  audit(tx: Prisma.TransactionClient, input: { actorSub: string; action: string; id: string; requestId: string;
    before?: string; after: string; version: number }): Promise<void>;
  event(type: "receipt" | "issue", input: { id: string; version: number; actorSub: string;
    correlationId: string; lines: { id: string; warehouseId: string; batchId: string; quantity: string;
      originIssuerInstanceId: string; originLotId: string; unit: "EA" | "KG" | "L" }[];
    movementIds: string[] }): OutboxEventInput[];
  submit(tx: Prisma.TransactionClient, input: { documentId: string; submittedDocumentVersion: number;
    creatorSub: string; warehouseIds: string[]; lineSnapshotSha256: string }): Promise<{ id: string; state: string }>;
  hash(lines: { lineNo: number; warehouseId: string; productId: string; batchId: string; quantity: number; unit: string }[]): string;
  confirmApproval(tx: Prisma.TransactionClient, input: { approvalRequestId: string; actorSub: string;
    currentLineSnapshotSha256: string }): Promise<void>;
  cancelApproval(tx: Prisma.TransactionClient, input: { approvalRequestId: string; actorSub: string; reason: string;
    approved: boolean }): Promise<void>;
};

function inScope(actor: Actor, warehouseId: string) {
  if (!actor.roles.includes("administrator") && !actor.unitIds.includes(warehouseId)) {
    throw new DomainError("WAREHOUSE_SCOPE_REQUIRED", 403);
  }
}

function normalizeTransition(error: unknown): never {
  if (error instanceof InvalidTransitionError) throw new DomainError(error.code, error.httpStatus);
  throw error;
}

function allocationsFor(kind: TradingKind, lines: LineInput[], ids: string[],
  prepared: { stockQuantity: string; unit: "EA" | "KG" | "L" }[]) {
  if (kind === "goods_receipt") {
    if (lines.some((line) => line.sources !== undefined)) throw new DomainError("FIELD_NOT_ALLOWED", 422);
    return [];
  }
  const count = lines.filter((line) => line.sources !== undefined).length;
  if (count && count !== lines.length) throw new DomainError("ISSUE_SOURCE_INCOMPLETE", 422);
  const allocations = lines.flatMap((line, index) => {
    if (!line.sources) return [];
    if (!line.sources.length || line.sources.length > 100 ||
        new Set(line.sources.map((item) => item.sourceLineId)).size !== line.sources.length ||
        line.sources.some((item) => !/^(?:0|[1-9]\d{0,16})(?:\.\d{1,3})?$/.test(item.quantity) ||
          new Decimal(item.quantity).lte(0) ||
          (prepared[index]!.unit === "EA" && !new Decimal(item.quantity).isInteger())) ||
        !line.sources.reduce((sum, item) => sum.plus(item.quantity), new Decimal(0))
          .eq(prepared[index]!.stockQuantity)) throw new DomainError("ISSUE_SOURCE_INCOMPLETE", 422);
    return line.sources.map((item) => ({ id: randomUUID(), issueLineId: ids[index]!,
      sourceLineId: item.sourceLineId, quantity: item.quantity }));
  });
  if (allocations.length > 1000) throw new DomainError("ISSUE_SOURCE_LIMIT", 422);
  return allocations;
}

export function createDocumentService(ports: TradingPorts) {
  async function validateLine(ctx: Context, line: LineInput, posting = false) {
    const repo = createTradingRepos(ctx.tx);
    inScope(ctx.actor, line.warehouseId);
    const [variant, batch, warehouse] = await Promise.all([
      repo.findVariant(line.productVariantId), repo.findBatch(line.batchId), repo.findWarehouse(line.warehouseId),
    ]);
    if (!variant || variant.deletedAt || !variant.isActive || variant.product.deletedAt || !variant.product.isActive) {
      throw new DomainError("VARIANT_NOT_FOUND", 422);
    }
    if (!batch || batch.productVariantId !== variant.id || batch.productId !== variant.productId) {
      throw new DomainError("BATCH_PRODUCT_MISMATCH", 422);
    }
    if (!warehouse || warehouse.status !== "active") throw new DomainError("WAREHOUSE_NOT_ACTIVE", 422);
    const uoms = variant.uoms.map((item) => ({ uomId: item.uomId,
      isStockKeeping: item.isStockKeeping, factorToStockUom: item.factorToStockUom.toFixed() }));
    const converted = convertToStock(line.quantity, line.uomId, uoms);
    const stockUom = variant.uoms.find((item) => item.isStockKeeping)!;
    if (posting) {
      if (batch.qualityStatus !== "available") throw new DomainError("BATCH_QUALITY_BLOCKED", 422);
      const timezone = (await repo.findOrganization())?.timezone ?? "UTC";
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone,
        year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      if (batch.expiresOn && batch.expiresOn.toISOString().slice(0, 10) < today) {
        throw new DomainError("BATCH_EXPIRED", 422);
      }
    }
    const unit = ({ count: "EA", mass: "KG", volume: "L" } as const)[stockUom.uom.kind as "count" | "mass" | "volume"];
    if (!unit) throw new DomainError("UOM_KIND_INVALID", 422);
    return { ...converted, productId: variant.productId, batch, unit };
  }

  async function view(ctx: Context, id: string, kind: TradingKind) {
    const repo = createTradingRepos(ctx.tx);
    const doc = await repo.getAggregate(id);
    if (!doc || doc.documentType !== kind) throw new DomainError("DOCUMENT_NOT_FOUND", 404);
    if (!doc.lines.length && !ctx.actor.roles.includes("administrator") && doc.createdBySub !== ctx.actor.userId) {
      throw new DomainError("WAREHOUSE_SCOPE_REQUIRED", 403);
    }
    const lines = await Promise.all(doc.lines.map(async (line) => {
      inScope(ctx.actor, line.warehouseId);
      const converted = doc.status === "draft" && line.quantity
        ? await validateLine(ctx, { warehouseId: line.warehouseId, productVariantId: line.productVariantId,
          batchId: line.batchId, uomId: line.uomId, quantity: line.quantity.toFixed() }) : null;
      return { id: line.id, lineNo: line.lineNo, warehouseId: line.warehouseId,
        productVariantId: line.productVariantId, productId: line.productId, batchId: line.batchId,
        quantity: line.quantity?.toFixed(3) ?? null, uomId: line.uomId,
        sources: line.sourceAllocations.map((row) => ({ sourceLineId: row.sourceLineId,
          quantity: row.quantity.toFixed(3) })),
        ...(converted ? { stockQuantity: converted.stockQuantity, stockUomId: converted.stockUomId } : {}) };
    }));
    const approval = kind === "goods_issue" ? await repo.findApproval(id) : null;
    const approvalHistory = approval ? await repo.findApprovalHistory(approval.id) : [];
    const receipt = kind === "goods_receipt" ? doc.receiptDetail : null;
    return { id: doc.id, documentType: doc.documentType, documentNumber: doc.documentNumber,
      status: doc.status, version: doc.version, note: doc.note, purpose: doc.issuePurpose,
      correctionOfDocumentId: doc.correctionOfDocumentId, correctionReason: doc.correctionReason,
      localSupplierId: receipt?.localSupplierId ?? null,
      localSupplier: receipt?.localSupplier
        ? { id: receipt.localSupplier.id, code: receipt.localSupplier.code,
          displayName: receipt.localSupplier.displayName }
        : null,
      createdAt: doc.createdAt.toISOString(), confirmedAt: doc.confirmedAt?.toISOString() ?? null,
      approval: approval ? { id: approval.id, state: approval.state, lineHash: approval.lineSnapshotSha256,
        processInstanceId: approval.flowableProcessId, processDefinitionVersion: approval.flowableDefinitionVersion,
        history: approvalHistory.map((entry) => ({ action: entry.action, at: entry.createdAt.toISOString(),
          before: entry.beforeSummary, after: entry.afterSummary })) } : null, lines };
  }

  async function resolveLocalSupplier(ctx: Context, localSupplierId: string | null | undefined) {
    if (localSupplierId === undefined || localSupplierId === null) return null;
    const row = await ctx.tx.localSupplier.findUnique({ where: { id: localSupplierId } });
    if (!row || row.status !== "active") throw new DomainError("LOCAL_SUPPLIER_NOT_FOUND", 422);
    return row.id;
  }

  async function correction(ctx: Context, id: string, kind: TradingKind, input: DocumentInput) {
    const repo = createTradingRepos(ctx.tx);
    const source = input.correctionOfDocumentId ? await repo.getAggregate(input.correctionOfDocumentId) : null;
    try {
      checkCorrection({ documentId: id, documentType: kind, correctionOfDocumentId: input.correctionOfDocumentId,
        correctionReason: input.correctionReason, sourceType: source?.documentType as TradingKind | undefined,
        sourceStatus: source?.status as DocumentStatus | undefined,
        existingActiveCorrection: source ? !!(await repo.findActiveCorrection(source.id)) : false });
    } catch (err) { normalizeTransition(err); }
  }

  async function create(ctx: Context, kind: TradingKind, input: DocumentInput) {
    if (kind === "goods_issue" && !["partner_transfer", "sale", "other"].includes(input.purpose ?? "")) {
      throw new DomainError("ISSUE_PURPOSE_REQUIRED", 422);
    }
    const id = randomUUID();
    await correction(ctx, id, kind, input);
    if (input.lines.length > 100) throw new DomainError("TOO_MANY_LINES", 422);
    const prepared = await Promise.all(input.lines.map((line) => validateLine(ctx, line)));
    const lineIds = input.lines.map(() => randomUUID());
    const allocations = allocationsFor(kind, input.lines, lineIds, prepared);
    const repo = createTradingRepos(ctx.tx);
    if (allocations.length) await repo.checkSourceReferences(input.lines,
      prepared.map((item) => item.stockUomId));
    if (kind === "goods_issue" && input.localSupplierId !== undefined && input.localSupplierId !== null) {
      throw new DomainError("FIELD_NOT_ALLOWED", 422);
    }
    const localSupplierId = kind === "goods_receipt"
      ? await resolveLocalSupplier(ctx, input.localSupplierId)
      : null;
    await repo.createDocument({ id, documentType: kind, createdBySub: ctx.actor.userId,
      correlationId: ctx.requestId, note: input.note, issuePurpose: kind === "goods_issue" ? input.purpose : null,
      correctionOfDocumentId: input.correctionOfDocumentId, correctionReason: input.correctionReason });
    if (kind === "goods_receipt") {
      await repo.attachDetail({ type: "goods_receipt", data: { documentId: id, localSupplierId } });
    }
    await repo.createLines(id, input.lines.map((line, i) => ({ id: lineIds[i]!, lineNo: i + 1,
      warehouseId: line.warehouseId, batchId: line.batchId, productVariantId: line.productVariantId,
      productId: prepared[i]!.productId, uomId: line.uomId, quantity: line.quantity })));
    if (allocations.length) await ctx.tx.issueSourceAllocation.createMany({ data: allocations });
    await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: "trading.document.create",
      id, requestId: ctx.requestId, after: "draft", version: 1 });
    return view(ctx, id, kind);
  }

  async function action(
    ctx: Context,
    kind: TradingKind,
    id: string,
    actionName: "submit" | "approve" | "reject" | "confirm" | "cancel",
    version: number,
  ) {
    const repo = createTradingRepos(ctx.tx);
    await repo.lockDocument(id);
    const doc = await repo.getAggregate(id);
    if (!doc || doc.documentType !== kind) throw new DomainError("DOCUMENT_NOT_FOUND", 404);
    if (doc.version !== version) throw new DomainError("VERSION_CONFLICT", 409);
    if (kind === "goods_issue" && (actionName === "approve" || actionName === "reject")) {
      throw new DomainError("WRONG_STATE", 409);
    }
    if (actionName === "confirm" && kind === "goods_issue" && doc.status !== "approved") {
      throw new DomainError("WRONG_STATE", 409);
    }
    if (kind === "goods_receipt" && actionName === "confirm" &&
        doc.status === "draft" &&
        !ctx.actor.roles.some((r) => ["administrator", "warehouse_manager", "warehouse_staff"].includes(r))) {
      throw new DomainError("WRONG_STATE", 409);
    }
    try {
      checkTransition(kind, doc.status, actionName);
      if (kind === "goods_receipt" && (actionName === "approve" || actionName === "reject")) {
        applyDocumentAction({
          type: "goods_receipt",
          status: doc.status as DocumentStatus,
          action: actionName,
          createdBySub: doc.createdBySub,
          approval: {
            state: actionName === "approve" ? "approved" : "rejected",
            actorSub: ctx.actor.userId,
            actorIsAdministrator: ctx.actor.roles.includes("administrator"),
          },
        });
      }
    } catch (err) { normalizeTransition(err); }
    doc.lines.forEach((line) => inScope(ctx.actor, line.warehouseId));
    const approval = kind === "goods_issue" ? await repo.findApproval(id) : null;
    if (actionName === "cancel" && approval && approval.state !== "cancelled") {
      await ports.cancelApproval(ctx.tx, { approvalRequestId: approval.id, actorSub: ctx.actor.userId,
        reason: "Document cancelled", approved: approval.state === "approved" });
    }
    let lines = doc.lines;
    if (!["cancel", "approve", "reject"].includes(actionName)) {
      checkLines(lines.map((line) => ({ ...line, quantity: line.quantity?.toFixed() ?? null })));
      const prepared = await Promise.all(lines.map(async (line) => validateLine(ctx, {
        warehouseId: line.warehouseId, batchId: line.batchId, productVariantId: line.productVariantId,
        uomId: line.uomId, quantity: line.quantity!.toFixed(),
      }, true)));
      if (actionName === "submit" || actionName === "confirm" || kind === "goods_receipt") {
        for (const [i, line] of lines.entries()) {
          await repo.normalizeLine(line.id, prepared[i]!.stockQuantity, prepared[i]!.stockUomId);
        }
        lines = (await repo.getAggregate(id))!.lines;
      }
    }
    const hash = () => ports.hash(lines.map((line) => {
      if (line.quantity!.mul(1000).gt(Number.MAX_SAFE_INTEGER)) {
        throw new DomainError("APPROVAL_QUANTITY_UNSAFE", 422);
      }
      return { lineNo: line.lineNo,
      warehouseId: line.warehouseId, productId: line.productId, batchId: line.batchId,
      quantity: Number(line.quantity!.toFixed()), unit: line.uomId };
    }));
    const isAdmin = ctx.actor.roles.includes("administrator");
    let confirmApproval:
      | {
          state: "approved";
          approvedLineSnapshotSha256: string;
          currentLineSnapshotSha256: string;
          actorHasWarehouseScope: boolean;
          actorIsAdministrator: boolean;
        }
      | undefined;
    if (kind === "goods_issue" && actionName === "confirm") {
      if (!approval) throw new DomainError("APPROVAL_NOT_YET_APPROVED", 409);
      if (approval.state === "rejected") throw new DomainError("APPROVAL_REJECTED", 409);
      if (approval.state !== "approved" || approval.haltReason) {
        throw new DomainError("APPROVAL_NOT_YET_APPROVED", 409);
      }
      const currentHash = hash();
      if (approval.lineSnapshotSha256 !== currentHash) {
        throw new DomainError("APPROVAL_LINE_MISMATCH", 409);
      }
      const approvedWarehouses = Array.isArray(approval.warehouseIds)
        ? (approval.warehouseIds as string[])
        : [];
      const actorHasWarehouseScope =
        isAdmin ||
        (approvedWarehouses.length > 0 &&
          approvedWarehouses.every((warehouseId) => ctx.actor.unitIds.includes(warehouseId)));
      confirmApproval = {
        state: "approved",
        approvedLineSnapshotSha256: approval.lineSnapshotSha256,
        currentLineSnapshotSha256: currentHash,
        actorHasWarehouseScope,
        actorIsAdministrator: isAdmin,
      };
    }
    const next = applyDocumentAction({
      type: kind,
      status: doc.status as DocumentStatus,
      action: actionName,
      createdBySub: doc.createdBySub,
      approval: actionName === "approve"
        ? {
          state: "approved",
          actorSub: ctx.actor.userId,
          actorIsAdministrator: isAdmin,
        }
        : actionName === "reject"
          ? {
            state: "rejected",
            actorSub: ctx.actor.userId,
            actorIsAdministrator: isAdmin,
          }
          : confirmApproval,
    });
    if (kind === "goods_receipt" && actionName === "confirm") {
      await repo.bindReceiptLots(lines.map((line) => line.batchId),
        doc.receiptDetail?.localSupplierId ?? null);
    }
    const updated = await repo.transition(id, doc.status, version, next, ctx.actor.userId);
    if (!updated) throw new DomainError("VERSION_CONFLICT", 409);
    if (kind === "goods_issue" && actionName === "submit") {
      await ports.submit(ctx.tx, { documentId: id, submittedDocumentVersion: updated.version,
        creatorSub: doc.createdBySub, warehouseIds: [...new Set(lines.map((line) => line.warehouseId))].sort(),
        lineSnapshotSha256: hash() });
    }
    const movementIds: string[] = [];
    if (actionName === "confirm") {
      if (kind === "goods_issue") {
        if (!approval || !confirmApproval) throw new DomainError("APPROVAL_NOT_YET_APPROVED", 409);
        await ports.confirmApproval(ctx.tx, { approvalRequestId: approval.id,
          actorSub: ctx.actor.userId, currentLineSnapshotSha256: confirmApproval.currentLineSnapshotSha256 });
        const keys = aggregateDemand(lines.map((line) => ({ warehouseId: line.warehouseId,
          batchId: line.batchId, quantity: line.quantity! })));
        const balances = await repo.lockBalances(keys);
        for (const key of keys) {
          const available = balances.find((row) => row.warehouseId === key.warehouseId && row.batchId === key.batchId)?.quantity ?? new Decimal(0);
          if (available.lt(key.requested)) {
            throw new StockShortage(key.batchId, key.requested.toFixed(3), available.toFixed(3));
          }
        }
        await repo.validateIssueSources(lines);
      }
      for (const line of lines) {
        try {
          const result = await ports.adjust(ctx.tx, { warehouseId: line.warehouseId, batchId: line.batchId,
            productId: line.productId, productVariantId: line.productVariantId,
            sourceLineId: line.id, kind: kind === "goods_receipt" ? "receipt" : "issue",
            delta: kind === "goods_receipt" ? line.quantity! : line.quantity!.neg(),
            actorSub: ctx.actor.userId, correlationId: doc.correlationId });
          movementIds.push(result.movement.id);
        } catch (err) {
          if (err instanceof DomainError && err.code === "INSUFFICIENT_STOCK") {
            throw new DomainError("INSUFFICIENT_STOCK", 422);
          }
          throw err;
        }
      }
      const eventLines = await Promise.all(lines.map(async (line) => {
        const valid = await validateLine(ctx, { warehouseId: line.warehouseId, batchId: line.batchId,
          productVariantId: line.productVariantId, quantity: line.quantity!.toFixed(), uomId: line.uomId }, true);
        return { id: line.id, warehouseId: line.warehouseId, batchId: line.batchId,
          quantity: line.quantity!.toFixed(3), originIssuerInstanceId: valid.batch.originIssuerInstanceId,
          originLotId: valid.batch.originLotId, unit: valid.unit };
      }));
      for (const event of ports.event(kind === "goods_receipt" ? "receipt" : "issue", {
        id, version: updated.version, actorSub: ctx.actor.userId, correlationId: doc.correlationId,
        lines: eventLines, movementIds })) ctx.emit(event);
    }
    await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: `trading.document.${actionName}`,
      id, requestId: ctx.requestId, before: doc.status, after: next, version: updated.version });
    return { id, status: next, version: updated.version,
      ...(actionName === "confirm" ? { confirmedAt: updated.confirmedAt?.toISOString(), movementIds } : {}) };
  }

  return {
    create,
    view,
    async list(ctx: Context, kind: TradingKind, status?: DocumentStatus, cursorId?: string, limit = 20) {
      const page = await createTradingRepos(ctx.tx).list({ type: kind, status, cursorId, limit,
        ...(ctx.actor.roles.includes("administrator") ? {} : { warehouseIds: ctx.actor.unitIds,
          creatorSub: ctx.actor.userId }) });
      return { items: await Promise.all(page.items.map((doc) => view(ctx, doc.id, kind))), nextCursorId: page.nextCursorId };
    },
    async edit(ctx: Context, kind: TradingKind, id: string, expectedVersion: number,
      input: { lines?: LineInput[]; note?: string; localSupplierId?: string | null }) {
      const repo = createTradingRepos(ctx.tx);
      const doc = await repo.getAggregate(id);
      if (!doc || doc.documentType !== kind) throw new DomainError("DOCUMENT_NOT_FOUND", 404);
      if (doc.version !== expectedVersion) throw new DomainError("VERSION_CONFLICT", 409);
      try { checkTransition(kind, doc.status, "edit"); } catch (err) { normalizeTransition(err); }
      doc.lines.forEach((line) => inScope(ctx.actor, line.warehouseId));
      if (kind === "goods_issue" && input.localSupplierId !== undefined) {
        throw new DomainError("FIELD_NOT_ALLOWED", 422);
      }
      if (input.lines && input.lines.length > 100) throw new DomainError("TOO_MANY_LINES", 422);
      const prepared = await Promise.all((input.lines ?? []).map((line) => validateLine(ctx, line)));
      if (input.lines) {
        const lineIds = input.lines.map(() => randomUUID());
        const allocations = allocationsFor(kind, input.lines, lineIds, prepared);
        if (allocations.length) await repo.checkSourceReferences(input.lines,
          prepared.map((item) => item.stockUomId));
        const lines = input.lines.map((line, i) => ({ id: lineIds[i]!, lineNo: i + 1,
          warehouseId: line.warehouseId, batchId: line.batchId, productVariantId: line.productVariantId,
          productId: prepared[i]!.productId, uomId: line.uomId, quantity: line.quantity }));
        if (!await repo.replaceLines(id, expectedVersion, lines, input.note)) throw new DomainError("VERSION_CONFLICT", 409);
        if (allocations.length) await ctx.tx.issueSourceAllocation.createMany({ data: allocations });
      } else if (!await repo.updateDraft(id, expectedVersion, { note: input.note })) {
        throw new DomainError("VERSION_CONFLICT", 409);
      }
      if (kind === "goods_receipt" && input.localSupplierId !== undefined) {
        const localSupplierId = await resolveLocalSupplier(ctx, input.localSupplierId);
        await ctx.tx.receiptDetail.upsert({
          where: { documentId: id },
          create: { documentId: id, localSupplierId },
          update: { localSupplierId },
        });
      }
      await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: "trading.document.edit",
        id, requestId: ctx.requestId, before: "draft", after: "draft", version: expectedVersion + 1 });
      return view(ctx, id, kind);
    },
    action,
    /**
     * ADR 0019 POS sale fast-path: create purpose=sale GI, auto-approve without Flowable, confirm + stock.
     * Non-sale purposes must use submit → Flowable → confirm.
     */
    async createAndConfirmSaleIssue(ctx: Context, input: DocumentInput) {
      if (input.purpose !== "sale") throw new DomainError("ISSUE_PURPOSE_REQUIRED", 422);
      const created = await create(ctx, "goods_issue", input) as { id: string; version: number };
      const repo = createTradingRepos(ctx.tx);
      await repo.lockDocument(created.id);
      let doc = await repo.getAggregate(created.id);
      if (!doc || doc.documentType !== "goods_issue" || doc.issuePurpose !== "sale") {
        throw new DomainError("DOCUMENT_NOT_FOUND", 404);
      }
      doc.lines.forEach((line) => inScope(ctx.actor, line.warehouseId));
      checkLines(doc.lines.map((line) => ({ ...line, quantity: line.quantity?.toFixed() ?? null })));
      const prepared = await Promise.all(doc.lines.map(async (line) => validateLine(ctx, {
        warehouseId: line.warehouseId, batchId: line.batchId, productVariantId: line.productVariantId,
        uomId: line.uomId, quantity: line.quantity!.toFixed(),
      }, true)));
      for (const [i, line] of doc.lines.entries()) {
        await repo.normalizeLine(line.id, prepared[i]!.stockQuantity, prepared[i]!.stockUomId);
      }
      doc = (await repo.getAggregate(created.id))!;
      const lines = doc.lines;
      const lineSnapshotSha256 = ports.hash(lines.map((line) => {
        if (line.quantity!.mul(1000).gt(Number.MAX_SAFE_INTEGER)) {
          throw new DomainError("APPROVAL_QUANTITY_UNSAFE", 422);
        }
        return { lineNo: line.lineNo, warehouseId: line.warehouseId, productId: line.productId,
          batchId: line.batchId, quantity: Number(line.quantity!.toFixed()), unit: line.uomId };
      }));
      const approved = await repo.transition(created.id, "draft", doc.version, "approved", ctx.actor.userId);
      if (!approved) throw new DomainError("VERSION_CONFLICT", 409);
      await ctx.tx.approvalRequest.create({
        data: {
          id: randomUUID(),
          documentId: created.id,
          submittedDocumentVersion: approved.version,
          creatorSub: doc.createdBySub,
          warehouseIds: [...new Set(lines.map((line) => line.warehouseId))].sort(),
          lineSnapshotSha256,
          state: "approved",
          decision: "approved",
          decisionReason: "POS sale fast-path (ADR 0019)",
          approverSub: ctx.actor.userId,
          decidedAt: new Date(),
          version: 1,
        },
      });
      await ports.audit(ctx.tx, { actorSub: ctx.actor.userId, action: "trading.document.pos_sale_fast_path",
        id: created.id, requestId: ctx.requestId, before: "draft", after: "approved", version: approved.version });
      return action(ctx, "goods_issue", created.id, "confirm", approved.version);
    },
  };
}

export class StockShortage extends DomainError {
  constructor(readonly batchId: string, readonly requested: string, readonly available: string) {
    super("INSUFFICIENT_STOCK", 422);
  }
}
