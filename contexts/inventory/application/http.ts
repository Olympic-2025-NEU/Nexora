// SPDX-License-Identifier: AGPL-3.0-only
import type {
  StockBalanceRecord,
  StockMovementRecord,
  WarehouseRecord,
} from "../domain/types";

export function projectWarehouse(warehouse: WarehouseRecord) {
  return {
    id: warehouse.id,
    code: warehouse.code,
    name: warehouse.name,
    status: warehouse.status,
    version: warehouse.version,
  };
}

export function projectBalance(balance: StockBalanceRecord) {
  return {
    warehouseId: balance.warehouseId,
    warehouseCode: balance.warehouseCode ?? null,
    warehouseName: balance.warehouseName ?? null,
    productId: balance.productId,
    productName: balance.productName ?? null,
    productVariantId: balance.productVariantId,
    variantSku: balance.variantSku ?? null,
    variantBarcode: balance.variantBarcode ?? null,
    batchId: balance.batchId,
    batchLocalCode: balance.batchLocalCode ?? null,
    batchExpiresOn: balance.batchExpiresOn ? balance.batchExpiresOn.toISOString().slice(0, 10) : null,
    batchQualityStatus: balance.batchQualityStatus ?? null,
    quantity: balance.quantity.toFixed(),
    stockUomId: balance.stockUomId,
    stockUomName: balance.stockUomName ?? null,
    unitKind: balance.unitKind,
    updatedAt: balance.updatedAt.toISOString(),
  };
}

export function projectMovement(movement: StockMovementRecord) {
  return {
    id: movement.id,
    kind: movement.kind,
    warehouseId: movement.warehouseId,
    warehouseCode: movement.warehouseCode ?? null,
    warehouseName: movement.warehouseName ?? null,
    batchId: movement.batchId,
    batchLocalCode: movement.batchLocalCode ?? null,
    productId: movement.productId,
    productName: movement.productName ?? null,
    productVariantId: movement.productVariantId,
    variantSku: movement.variantSku ?? null,
    stockUomName: movement.stockUomName ?? null,
    delta: movement.delta.toFixed(),
    balanceAfter: movement.balanceAfter.toFixed(),
    sourceDocumentId: movement.sourceLineId,
    createdAt: movement.createdAt.toISOString(),
  };
}
