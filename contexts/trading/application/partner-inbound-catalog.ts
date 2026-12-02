// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { DomainError } from "@/platform/kernel/errors";
import type { Announcement } from "./inbound-announcements";

type Tx = Prisma.TransactionClient;
type Lot = Announcement["lots"][number];

const UNIT_KIND = { EA: "count", KG: "mass", L: "volume" } as const;
const PARTNER_CATEGORY_CODE = "PARTNER-INBOUND";

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function snapshotOf(lot: Lot): { name: string; sku: string | null } {
  const name = lot.productSnapshot?.name?.trim() || `Partner product ${lot.product.productId.slice(0, 8)}`;
  const sku = lot.productSnapshot?.sku?.trim() || null;
  return { name: name.slice(0, 200), sku: sku ? sku.slice(0, 64) : null };
}

function federationSource(lot: Lot) {
  return { instanceId: lot.product.instanceId, productId: lot.product.productId };
}

function partnerSku(lot: Lot, snapshotSku: string | null): string {
  const source = federationSource(lot);
  const prefix = `P-${createHash("sha256").update(`${source.instanceId}:${source.productId}`)
    .digest("hex").slice(0, 12).toUpperCase()}`;
  return `${prefix}-${(snapshotSku ?? "SKU").slice(0, 64 - prefix.length - 1)}`;
}

/** A transfer line, rather than the upstream origin lot, owns one local stock lot. */
export function inboundSourceKey(message: { issuerInstanceId: string; messageId: string }, lot: Lot) {
  return createHash("sha256").update(`${message.issuerInstanceId}:${message.messageId}:${lot.sourceLineId}`)
    .digest("hex");
}

async function ensurePartnerCategory(tx: Tx, actorSub: string): Promise<string> {
  const existing = await tx.category.findUnique({ where: { code: PARTNER_CATEGORY_CODE } });
  if (existing && !existing.deletedAt) return existing.id;
  try {
    const created = await tx.category.create({
      data: {
        id: randomUUID(),
        code: PARTNER_CATEGORY_CODE,
        name: "Partner inbound",
        nameNormalized: "partner inbound",
        createdBySub: actorSub,
      },
    });
    return created.id;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      const again = await tx.category.findUniqueOrThrow({ where: { code: PARTNER_CATEGORY_CODE } });
      return again.id;
    }
    throw error;
  }
}

async function resolveStockUom(tx: Tx, unit: Lot["unit"]): Promise<{ id: string }> {
  const kind = UNIT_KIND[unit];
  const uom = await tx.uom.findFirst({
    where: { kind, deletedAt: null, isActive: true },
    orderBy: [{ isSystemDefault: "desc" }, { code: "asc" }],
  });
  if (!uom) throw new DomainError("UOM_KIND_INVALID", 422);
  return { id: uom.id };
}

async function findProductByFederationSource(tx: Tx, lot: Lot) {
  const source = federationSource(lot);
  const rows = await tx.product.findMany({
    where: {
      deletedAt: null,
      attributes: { path: ["federationSource", "productId"], equals: source.productId },
    },
    include: { variants: { where: { deletedAt: null }, take: 5 } },
    take: 20,
  });
  return rows.find((row) => {
    const attrs = row.attributes as { federationSource?: { instanceId?: string; productId?: string } };
    return attrs.federationSource?.instanceId === source.instanceId
      && attrs.federationSource?.productId === source.productId;
  }) ?? null;
}

/**
 * Resolve or create local product/variant/batch for a partner announcement lot.
 * Identity remains origin (issuer, lotId); productSnapshot only seeds display fields.
 */
export async function ensureLocalBatchForPartnerLot(
  tx: Tx,
  lot: Lot,
  actorSub: string,
  message: { issuerInstanceId: string; messageId: string },
): Promise<{
  id: string;
  productId: string;
  productVariantId: string;
  originIssuerInstanceId: string;
  originLotId: string;
}> {
  const sourceKey = inboundSourceKey(message, lot);
  const existing = await tx.batch.findUnique({ where: { inboundSourceKey: sourceKey } });
  if (existing) {
    return {
      id: existing.id,
      productId: existing.productId,
      productVariantId: existing.productVariantId,
      originIssuerInstanceId: existing.originIssuerInstanceId,
      originLotId: existing.originLotId,
    };
  }

  const snap = snapshotOf(lot);
  const uom = await resolveStockUom(tx, lot.unit);
  let product = await findProductByFederationSource(tx, lot);
  let variant = product?.variants.find((row) => row.isActive) ?? product?.variants[0] ?? null;

  if (!product) {
    const categoryId = await ensurePartnerCategory(tx, actorSub);
    const productId = randomUUID();
    product = await tx.product.create({
      data: {
        id: productId,
        name: snap.name,
        searchText: normalizeName(snap.name),
        categoryId,
        attributes: { federationSource: federationSource(lot) },
        createdBySub: actorSub,
        variants: {
          create: {
            id: randomUUID(),
            sku: partnerSku(lot, snap.sku),
            isPrimary: true,
            createdBySub: actorSub,
            uoms: {
              create: {
                id: randomUUID(),
                uomId: uom.id,
                isStockKeeping: true,
                factorToStockUom: 1,
              },
            },
          },
        },
      },
      include: { variants: true },
    });
    variant = product.variants[0]!;
  } else if (variant) {
    const hasStock = await tx.productVariantUom.findFirst({
      where: { productVariantId: variant.id, isStockKeeping: true },
    });
    if (!hasStock) {
      await tx.productVariantUom.create({
        data: {
          id: randomUUID(),
          productVariantId: variant.id,
          uomId: uom.id,
          isStockKeeping: true,
          factorToStockUom: 1,
        },
      });
    }
  } else {
    variant = await tx.productVariant.create({
      data: {
        id: randomUUID(),
        productId: product.id,
        sku: partnerSku(lot, snap.sku),
        isPrimary: true,
        createdBySub: actorSub,
        uoms: {
          create: {
            id: randomUUID(),
            uomId: uom.id,
            isStockKeeping: true,
            factorToStockUom: 1,
          },
        },
      },
    });
  }

  const localCode = `P-${sourceKey.slice(0, 12).toUpperCase()}`;
  const sourcePartner = await tx.partner.findUnique({
    where: { issuerInstanceId: message.issuerInstanceId }, select: { id: true } });

  try {
    const batch = await tx.batch.create({
      data: {
        id: randomUUID(),
        productId: product.id,
        productVariantId: variant.id,
        localCode,
        originIssuerInstanceId: lot.originLot.issuerInstanceId,
        originLotId: lot.originLot.lotId,
        inboundSourceKey: sourceKey,
        sourcePartnerId: sourcePartner?.id ?? null,
        qualityStatus: "inspect",
        createdBySub: actorSub,
      },
    });
    return {
      id: batch.id,
      productId: batch.productId,
      productVariantId: batch.productVariantId,
      originIssuerInstanceId: batch.originIssuerInstanceId,
      originLotId: batch.originLotId,
    };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      const raced = await tx.batch.findUniqueOrThrow({ where: { inboundSourceKey: sourceKey } });
      return {
        id: raced.id,
        productId: raced.productId,
        productVariantId: raced.productVariantId,
        originIssuerInstanceId: raced.originIssuerInstanceId,
        originLotId: raced.originLotId,
      };
    }
    throw error;
  }
}
