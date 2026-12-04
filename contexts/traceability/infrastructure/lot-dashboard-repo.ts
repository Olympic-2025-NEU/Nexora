// SPDX-License-Identifier: AGPL-3.0-only
import type { Prisma, PrismaClient } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import type { Actor } from "@/platform/identity/actor";
import { DomainError } from "@/platform/kernel/errors";

export type LotDashboardFilters = { q?: string; supplierId?: string;
  warehouseId?: string; batchId?: string;
  sourceKind?: "local_supplier" | "nexora_partner" | "unknown";
  cursorId?: string; limit: number };

export async function listLotDashboard(db: PrismaClient, actor: Actor,
  filters: LotDashboardFilters) {
  const scope = actor.roles.includes("administrator") ? undefined : [...actor.unitIds];
  if (filters.warehouseId && scope && !scope.includes(filters.warehouseId)) {
    throw new DomainError("WAREHOUSE_SCOPE_REQUIRED", 403);
  }
  const warehouseIds = filters.warehouseId ? [filters.warehouseId] : scope;
  const inboundLine: Prisma.DocumentLineWhereInput = {
    document: { documentType: { in: ["goods_receipt", "receiving_confirmation"] },
      status: "confirmed" },
    ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
  };
  const q = filters.q?.trim();
  const where: Prisma.BatchWhereInput = {
    documentLines: { some: inboundLine },
    ...(filters.batchId ? { id: filters.batchId } : {}),
    ...(filters.supplierId ? { sourceLocalSupplierId: filters.supplierId } : {}),
    ...(filters.sourceKind === "local_supplier" ? { sourceLocalSupplierId: { not: null } } :
      filters.sourceKind === "nexora_partner" ? { sourcePartnerId: { not: null } } :
        filters.sourceKind === "unknown" ? { sourceLocalSupplierId: null,
          sourcePartnerId: null } : {}),
    ...(q ? { OR: [
      { localCode: { contains: q, mode: "insensitive" } },
      { supplierLotCode: { contains: q, mode: "insensitive" } },
      { product: { name: { contains: q, mode: "insensitive" } } },
      { sourceLocalSupplier: { displayName: { contains: q, mode: "insensitive" } } },
    ] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.batch.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: filters.limit + 1,
      ...(filters.cursorId ? { cursor: { id: filters.cursorId }, skip: 1 } : {}),
      include: {
        product: { select: { name: true } },
        variant: { select: { uoms: { where: { isStockKeeping: true }, take: 1,
          select: { uom: { select: { code: true } } } } } },
        sourceLocalSupplier: { select: { displayName: true, code: true } },
        balances: { where: warehouseIds ? { warehouseId: { in: warehouseIds } } : {},
          select: { quantity: true, warehouse: { select: { name: true } } } },
        documentLines: { where: inboundLine, orderBy: { createdAt: "desc" }, take: 1,
          select: { document: { select: { documentNumber: true, confirmedAt: true } },
            warehouse: { select: { name: true } } } },
        _count: { select: { traceEvents: true,
          documentLines: { where: inboundLine } } },
      } }),
    db.batch.count({ where }),
  ]);
  const page = rows.slice(0, filters.limit);
  const partnerIds = [...new Set(page.flatMap((row) => row.sourcePartnerId ? [row.sourcePartnerId] : []))];
  const partners = partnerIds.length ? await db.partner.findMany({ where: { id: { in: partnerIds } },
    select: { id: true, displayName: true } }) : [];
  const partnerNames = new Map(partners.map((row) => [row.id, row.displayName]));
  return {
    total,
    nextCursor: rows.length > filters.limit ? page.at(-1)?.id ?? null : null,
    items: page.map((row) => {
      const sourceName = row.sourceLocalSupplier?.displayName ??
        (row.sourcePartnerId ? partnerNames.get(row.sourcePartnerId) ?? "Đối tác Nexora" :
          "Nguồn chưa xác định");
      const sourceKind = row.sourceLocalSupplierId ? "local_supplier" :
        row.sourcePartnerId ? "nexora_partner" : "unknown";
      const stock = row.balances.reduce((sum, balance) => sum.add(balance.quantity), new Decimal(0));
      return { id: row.id, productName: row.product.name, localCode: row.localCode,
        supplierLotCode: row.supplierLotCode, sourceName, sourceKind,
        qualityStatus: row.qualityStatus, receivedAt:
          row.documentLines[0]?.document.confirmedAt?.toISOString() ?? null,
        receiptNumber: row.documentLines[0]?.document.documentNumber ?? null,
        warehouseNames: [...new Set(row.balances.map((balance) => balance.warehouse.name)
          .concat(row.documentLines[0]?.warehouse.name ?? []))],
        stockQuantity: stock.toFixed(3), traceEventCount: row._count.traceEvents,
        stockUnit: row.variant.uoms[0]?.uom.code ?? "",
        traceState: row._count.documentLines > 1 ? "legacy_mixed" :
          row._count.traceEvents === 0 ? "pending" :
          sourceKind === "unknown" ? "source_unknown" : "recorded",
      };
    }),
  };
}
