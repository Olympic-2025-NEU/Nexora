// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ListFilters, type FilterField } from "@/app/components/ui/list-filters";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { filtersToSearchParams } from "@/app/lib/filter-params";

type Item = {
  id: string;
  documentType: string;
  documentNumber: string;
  status: string;
  version: number;
  createdBySub: string;
  createdAt: string;
  confirmedAt: string | null;
  linkedIssueId?: string;
  destinationPartnerId?: string;
  deliveryState?: string;
  sourceIssuerInstanceId?: string;
  sourceTransferId?: string;
};

type Detail = Item & {
  note: string | null;
  lines: {
    id: string;
    lineNo: number;
    warehouseId: string;
    warehouseName?: string | null;
    batchId: string;
    batchLocalCode?: string | null;
    productName?: string | null;
    variantSku?: string | null;
    uomName?: string | null;
    quantity: string | null;
    actualQuantity: string | null;
    countedQuantity: string | null;
  }[];
  movements: {
    id: string;
    lineId: string;
    kind: string;
    delta: string;
    balanceAfter: string;
    createdAt: string;
  }[];
  approval: { id: string; state: string; processInstanceId: string | null } | null;
  delivery?: { state: string; technicalAckAt: string | null; businessReceiptAt: string | null };
};

type BatchOpt = { id: string; localCode: string; productName?: string; variantSku?: string | null };
type PartnerOpt = { id: string; code: string; displayName: string };

const EMPTY_FILTERS: Record<string, string> = {
  type: "",
  status: "",
  batchId: "",
  partnerId: "",
  from: "",
  to: "",
};

function formatWhen(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(ts));
}

function formatType(type: string, t: (k: string) => string): string {
  switch (type) {
    case "goods_receipt":
      return t("trading.typeGoodsReceipt");
    case "goods_issue":
      return t("trading.typeGoodsIssue");
    case "partner_transfer":
      return t("trading.typePartnerTransfer");
    case "receiving_confirmation":
      return t("trading.typeReceivingConfirmation");
    case "stocktake":
      return t("trading.typeStocktake");
    case "sale_record":
      return t("trading.typeSaleRecord");
    default:
      return type;
  }
}

function formatStatus(status: string, t: (k: string) => string): string {
  switch (status) {
    case "draft":
      return t("trading.statusDraft");
    case "pending_approval":
      return t("trading.statusPendingApproval");
    case "approved":
      return t("trading.statusApproved");
    case "confirmed":
      return t("trading.statusConfirmed");
    case "cancelled":
      return t("trading.statusCancelled");
    case "rejected":
      return t("trading.statusRejected");
    default:
      return status;
  }
}

function formatMovementKind(kind: string, t: (k: string) => string): string {
  switch (kind) {
    case "receipt":
      return t("inventory.kindReceipt");
    case "issue":
      return t("inventory.kindIssue");
    case "receiving":
      return t("inventory.kindReceiving");
    case "stocktake":
      return t("inventory.kindStocktake");
    default:
      return kind;
  }
}

export function HistoryClient({ id }: { id?: string }) {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [partners, setPartners] = useState<PartnerOpt[]>([]);
  const [filters, setFilters] = useState<Record<string, string>>(EMPTY_FILTERS);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!id);

  useEffect(() => {
    if (id) return;
    let cancelled = false;
    void Promise.all([
      adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/partners?limit=100"),
    ]).then(async ([bRes, pRes]) => {
      if (cancelled) return;
      if (bRes.ok) {
        const bj = (await bRes.json()) as { data?: BatchOpt[] };
        setBatches(Array.isArray(bj.data) ? bj.data : []);
      }
      if (pRes.ok) {
        const pj = (await pRes.json()) as { data?: PartnerOpt[] };
        setPartners(Array.isArray(pj.data) ? pj.data : []);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const filterFields = useMemo<FilterField[]>(
    () => [
      {
        type: "select",
        key: "type",
        label: t("trading.type"),
        placeholder: t("trading.allTypes"),
        options: [
          { value: "goods_receipt", label: t("trading.typeGoodsReceipt") },
          { value: "goods_issue", label: t("trading.typeGoodsIssue") },
          { value: "partner_transfer", label: t("trading.typePartnerTransfer") },
          { value: "receiving_confirmation", label: t("trading.typeReceivingConfirmation") },
          { value: "stocktake", label: t("trading.typeStocktake") },
          { value: "sale_record", label: t("trading.typeSaleRecord") },
        ],
      },
      {
        type: "select",
        key: "status",
        label: t("trading.status"),
        placeholder: t("trading.allStatuses"),
        options: [
          { value: "draft", label: t("trading.statusDraft") },
          { value: "pending_approval", label: t("trading.statusPendingApproval") },
          { value: "approved", label: t("trading.statusApproved") },
          { value: "confirmed", label: t("trading.statusConfirmed") },
          { value: "rejected", label: t("trading.statusRejected") },
          { value: "cancelled", label: t("trading.statusCancelled") },
        ],
      },
      {
        type: "combobox",
        key: "batchId",
        label: t("inventory.colBatch"),
        placeholder: t("inventory.colBatch"),
        options: batches.map((b) => ({
          value: b.id,
          label: `${b.localCode}${b.productName ? ` · ${b.productName}` : ""}`,
        })),
      },
      {
        type: "combobox",
        key: "partnerId",
        label: t("partners.colName"),
        placeholder: t("partners.colName"),
        options: partners.map((p) => ({
          value: p.id,
          label: `${p.code} · ${p.displayName}`,
        })),
      },
      {
        type: "dateRange",
        fromKey: "from",
        toKey: "to",
        label: t("filters.dateRange"),
        placeholder: t("filters.pickDateRange"),
      },
    ],
    [batches, partners, t],
  );

  const load = useCallback(async () => {
    if (id) {
      setLoading(true);
      setError("");
      try {
        const response = await adminApi(`/api/v1/documents/${id}`);
        if (!response.ok) throw new Error(t("trading.historyDetailFailed"));
        setDetail((await response.json()).data as Detail);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("trading.historyDetailFailed"));
      } finally {
        setLoading(false);
      }
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = filtersToSearchParams(filters);
      const response = await adminApi(`/api/v1/documents?${params.toString()}`);
      if (!response.ok) throw new Error(t("trading.historyLoadFailed"));
      setItems(((await response.json()).data ?? []) as Item[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("trading.historyLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, [id, filters, t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  if (id) {
    if (loading && !detail) {
      return (
        <section className="w-full space-y-4">
          <p className="text-sm text-muted-foreground">{error || t("admin.loading")}</p>
        </section>
      );
    }
    if (!detail) {
      return (
        <section className="w-full space-y-4">
          <p className="text-sm text-destructive">{error || t("trading.historyDetailFailed")}</p>
          <Link href="/trading/history" className="text-sm text-primary hover:underline">
            ← {t("trading.backToHistory")}
          </Link>
        </section>
      );
    }
    return (
      <section className="w-full space-y-6">
        <PageHeader
          title={detail.documentNumber}
          description={`${formatType(detail.documentType, t)} · ${formatStatus(detail.status, t)} · ${formatWhen(detail.createdAt)}`}
        />
        {detail.note ? (
          <p className="text-sm text-muted-foreground">{detail.note}</p>
        ) : null}
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">#</th>
                <th className="px-3 py-2.5 font-medium">{t("inventory.colWarehouse")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inventory.colProduct")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inventory.colBatch")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inventory.colUom")}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t("orders.colQty")}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t("trading.actualQty")}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t("trading.countedQty")}</th>
              </tr>
            </thead>
            <tbody>
              {detail.lines.map((line) => (
                <tr key={line.id} className="border-b border-border/70">
                  <td className="px-3 py-2.5">{line.lineNo}</td>
                  <td className="px-3 py-2.5">
                    {line.warehouseName ?? line.warehouseId.slice(0, 8)}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="font-medium">{line.productName ?? t("nav.products")}</p>
                    {line.variantSku ? (
                      <p className="text-xs text-muted-foreground">SKU: {line.variantSku}</p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5">
                    {line.batchLocalCode ?? line.batchId.slice(0, 8)}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">{line.uomName ?? "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{line.quantity ?? "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {line.actualQuantity ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {line.countedQuantity ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{t("inventory.tabMovements")}</h2>
          {detail.movements.length === 0 ? (
            <p className="text-sm text-muted-foreground">—</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">{t("inventory.colKind")}</th>
                    <th className="px-3 py-2.5 text-right font-medium">{t("inventory.colDelta")}</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      {t("inventory.colBalanceAfter")}
                    </th>
                    <th className="px-3 py-2.5 font-medium">{t("trading.colTime")}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.movements.map((movement) => (
                    <tr key={movement.id} className="border-b border-border/70">
                      <td className="px-3 py-2.5">{formatMovementKind(movement.kind, t)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{movement.delta}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {movement.balanceAfter}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {formatWhen(movement.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <Link href="/trading/history" className="text-sm text-primary hover:underline">
          ← {t("trading.backToHistory")}
        </Link>
      </section>
    );
  }

  return (
    <section className="w-full space-y-6">
      <PageHeader title={t("trading.historyTitle")} />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <ListFilters
        fields={filterFields}
        values={filters}
        onApply={setFilters}
        applyLabel={t("filters.apply")}
        clearLabel={t("filters.clear")}
      />
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-6 py-10">
          <p className="text-sm text-muted-foreground">{t("trading.emptyHistory")}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">{t("trading.colNumber")}</th>
                <th className="px-3 py-2.5 font-medium">{t("trading.colType")}</th>
                <th className="px-3 py-2.5 font-medium">{t("trading.colStatus")}</th>
                <th className="px-3 py-2.5 font-medium">{t("trading.colTime")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-border/70 hover:bg-muted/20">
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/trading/history/${item.id}`}
                      className="font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {item.documentNumber}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">{formatType(item.documentType, t)}</td>
                  <td className="px-3 py-2.5">{formatStatus(item.status, t)}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {formatWhen(item.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
