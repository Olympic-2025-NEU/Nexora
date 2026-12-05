// SPDX-License-Identifier: AGPL-3.0-only
import { adminApi } from "@/app/lib/admin-api";

export type IssueDocument = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
  note?: string | null;
  purpose?: "other" | "sale" | "partner_transfer" | null;
  createdAt: string;
  approval?: { state: string } | null;
  lines: {
    stockQuantity?: string;
    quantity: string;
    warehouseId: string;
    batchId: string;
    productVariantId: string;
    uomId: string;
    sources?: { sourceLineId: string; quantity: string }[];
  }[];
};

export type Batch = {
  id: string;
  productVariantId: string;
  localCode: string;
  qualityStatus: string;
  expiresOn?: string;
};

export type Balance = { warehouseId: string; batchId: string; quantity: string };

export type UomOption = {
  uomId: string;
  factorToStockUom: string;
  isStockKeeping: boolean;
  code?: string | null;
  name?: string | null;
};

export type IssueSourceOption = {
  sourceLineId: string;
  documentNumber: string;
  documentType: string;
  availableQuantity: string;
  uomId: string;
};

export type TransferOptions = {
  issues: { id: string; documentNumber: string }[];
  partners: { id: string; displayName: string; issuerInstanceId: string }[];
};

export type Transfer = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
  note?: string | null;
  destinationPartnerId: string;
  destinationPartnerName?: string | null;
};

export type ProductHit = {
  id: string;
  name: string;
  isActive: boolean;
  primaryVariantId?: string | null;
  primarySku?: string | null;
  primaryBarcode?: string | null;
  baseUomId?: string | null;
  baseUomName?: string | null;
};

export type CartLine = {
  key: string;
  productVariantId: string;
  productId: string;
  productLabel: string;
  warehouseId: string;
  uomId: string;
  quantity: string;
};

export type IssueLinePayload = {
  warehouseId: string;
  productVariantId: string;
  batchId: string;
  quantity: string;
  uomId: string;
  sources: { sourceLineId: string; quantity: string }[];
};

export function newLineKey() {
  return crypto.randomUUID();
}

export function mapDomainError(
  t: (key: string) => string,
  body: { error?: string; details?: { requested: string; available: string } },
  status: number,
): Error {
  const code = body.error ?? "";
  if (code === "APPROVAL_NOT_CONFIRMED" || code === "APPROVAL_NOT_YET_APPROVED") {
    return new Error(t("trading.errApprovalNotReady"));
  }
  if (code === "APPROVAL_LINE_MISMATCH" || code === "APPROVAL_LINES_CHANGED") {
    return new Error(t("trading.errApprovalLinesChanged"));
  }
  if (code === "PARTNER_LINK_NOT_ACTIVE") {
    return new Error(t("trading.partnerOutboundLinkInactive"));
  }
  if (code === "BATCH_QUALITY_BLOCKED") {
    return new Error(t("trading.partnerOutboundQualityBlocked"));
  }
  if (status === 409 || code === "VERSION_CONFLICT") {
    return new Error(t("trading.errDocumentChanged"));
  }
  if (code === "INSUFFICIENT_STOCK" && body.details) {
    return new Error(
      `${t("trading.lotAutoInsufficient")} (${body.details.requested}/${body.details.available})`,
    );
  }
  if (code === "ISSUE_SOURCE_INCOMPLETE") {
    return new Error(t("trading.partnerOutboundMissingSources"));
  }
  return new Error(code || `HTTP ${status}`);
}

export async function responseError(response: Response, t: (key: string) => string) {
  const body = (await response.json()) as {
    error?: string;
    details?: { requested: string; available: string };
  };
  return mapDomainError(t, body, response.status);
}

export function statusLabel(t: (key: string) => string, status: string): string {
  if (status === "draft") return t("trading.statusDraft");
  if (status === "pending_approval") return t("trading.statusPendingApproval");
  if (status === "approved") return t("trading.statusApproved");
  if (status === "confirmed") return t("trading.statusConfirmed");
  if (status === "cancelled") return t("trading.statusCancelled");
  return status;
}

export function parseQty(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  return Math.round(n * 1000) / 1000;
}

export async function allocateIssueSources(
  input: {
    batchId: string;
    warehouseId: string;
    quantity: string;
    stockUomId: string;
  },
  t: (key: string) => string,
): Promise<{ sourceLineId: string; quantity: string }[]> {
  const need = parseQty(input.quantity);
  if (!Number.isFinite(need)) throw new Error(t("trading.lotAutoInsufficient"));
  const sources: { sourceLineId: string; quantity: string }[] = [];
  let remaining = need;
  let cursor: string | null = null;
  for (let page = 0; page < 20 && remaining > 0; page += 1) {
    const url =
      `/api/v1/lots/${input.batchId}/issue-sources?warehouseId=${input.warehouseId}&limit=100` +
      (cursor ? `&cursor=${cursor}` : "");
    const response = await adminApi(url);
    if (!response.ok) throw await responseError(response, t);
    const body = (await response.json()) as {
      data: IssueSourceOption[];
      page: { nextCursor: string | null };
    };
    for (const row of body.data) {
      if (remaining <= 0) break;
      if (row.uomId !== input.stockUomId) continue;
      const available = parseQty(row.availableQuantity);
      if (!Number.isFinite(available) || available <= 0) continue;
      const take = Math.min(remaining, available);
      sources.push({ sourceLineId: row.sourceLineId, quantity: take.toFixed(3) });
      remaining = Math.round((remaining - take) * 1000) / 1000;
    }
    cursor = body.page.nextCursor;
    if (!cursor) break;
  }
  if (remaining > 0 || !sources.length) {
    throw new Error(t("trading.partnerOutboundMissingSources"));
  }
  return sources;
}

export async function buildLinesForCartItem(
  line: CartLine,
  ctx: {
    batches: Batch[];
    balances: Balance[];
    uoms: UomOption[];
  },
  t: (key: string) => string,
): Promise<IssueLinePayload[]> {
  const qty = parseQty(line.quantity);
  if (!Number.isFinite(qty)) throw new Error(t("trading.lotAutoInsufficient"));
  const stockUomId = ctx.uoms.find((unit) => unit.isStockKeeping)?.uomId ?? line.uomId;
  const stockedBatches = ctx.batches
    .filter((row) => row.productVariantId === line.productVariantId)
    .map((row) => ({
      ...row,
      balance: parseQty(
        ctx.balances.find((b) => b.batchId === row.id && b.warehouseId === line.warehouseId)
          ?.quantity ?? "0",
      ),
    }))
    .filter((row) => Number.isFinite(row.balance) && row.balance > 0);
  const variantBatches = stockedBatches
    .filter((row) => row.qualityStatus === "available")
    .sort((a, b) => (a.expiresOn ?? "9999-12-31").localeCompare(b.expiresOn ?? "9999-12-31"));
  if (!variantBatches.length && stockedBatches.length) {
    throw new Error(t("trading.partnerOutboundQualityBlocked"));
  }
  const out: IssueLinePayload[] = [];
  let remaining = qty;
  for (const row of variantBatches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, row.balance);
    if (take <= 0) continue;
    const quantityStr = take.toFixed(3);
    const sources = await allocateIssueSources(
      {
        batchId: row.id,
        warehouseId: line.warehouseId,
        quantity: quantityStr,
        stockUomId,
      },
      t,
    );
    out.push({
      warehouseId: line.warehouseId,
      productVariantId: line.productVariantId,
      batchId: row.id,
      quantity: quantityStr,
      uomId: line.uomId,
      sources,
    });
    remaining = Math.round((remaining - take) * 1000) / 1000;
  }
  if (remaining > 0 || !out.length) {
    throw new Error(t("trading.lotAutoInsufficient"));
  }
  return out;
}

/** Create transfer (if needed) and confirm so partner receives outbound notice. */
export async function sendPartnerOutboundNotice(
  input: {
    issueId: string;
    destinationPartnerId: string;
    note?: string;
    existingTransfer?: Transfer | null;
  },
  t: (key: string) => string,
): Promise<Transfer> {
  let transfer = input.existingTransfer ?? null;
  if (!transfer) {
    const create = await adminApi("/api/v1/transfers", {
      method: "POST",
      headers: { "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        linkedIssueId: input.issueId,
        destinationPartnerId: input.destinationPartnerId,
        note: input.note?.trim() || undefined,
      }),
    });
    if (create.ok) {
      transfer = (await create.json()).data as Transfer;
    } else {
      const body = (await create.json()) as { error?: string };
      if (body.error !== "TRANSFER_ALREADY_EXISTS") {
        throw mapDomainError(t, body, create.status);
      }
      const lookup = await adminApi(
        `/api/v1/transfers?linkedIssueId=${encodeURIComponent(input.issueId)}`,
      );
      if (!lookup.ok) throw await responseError(lookup, t);
      transfer = ((await lookup.json()) as { data: Transfer[] }).data[0] ?? null;
      if (!transfer) throw new Error(t("admin.loadFailed"));
    }
  }
  if (transfer.status === "draft") {
    const confirm = await adminApi(`/api/v1/transfers/${transfer.id}/confirm`, {
      method: "POST",
      headers: {
        "if-match": String(transfer.version),
        "idempotency-key": crypto.randomUUID(),
      },
      body: "{}",
    });
    if (!confirm.ok) throw await responseError(confirm, t);
    const confirmed = (await confirm.json()).data as { status: string; version: number };
    transfer = { ...transfer, status: confirmed.status, version: confirmed.version };
  }
  return transfer;
}
