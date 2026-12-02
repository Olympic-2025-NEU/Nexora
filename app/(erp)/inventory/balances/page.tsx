// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { ListFilters, type FilterField } from "@/app/components/ui/list-filters";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { cn } from "@/app/lib/cn";

type WarehouseRow = {
  id: string;
  code: string;
  name: string;
};

type BalanceRow = {
  warehouseId: string;
  warehouseCode: string | null;
  warehouseName: string | null;
  productId: string;
  productName: string | null;
  productVariantId: string;
  variantSku: string | null;
  batchId: string;
  batchLocalCode: string | null;
  batchExpiresOn: string | null;
  batchQualityStatus: string | null;
  quantity: string;
  stockUomName: string | null;
  updatedAt: string;
};

type MovementRow = {
  id: string;
  kind: string;
  warehouseId: string;
  warehouseCode: string | null;
  warehouseName: string | null;
  batchId: string;
  batchLocalCode: string | null;
  productName: string | null;
  variantSku: string | null;
  stockUomName: string | null;
  delta: string;
  balanceAfter: string;
  createdAt: string;
};

function formatNumber(raw: string): string {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(n);
}

function formatWhen(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(ts));
}

function movementKindLabel(kind: string, t: (k: string) => string): string {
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

export default function InventoryBalancesPage() {
  const t = useT();
  const [tab, setTab] = useState<"balances" | "movements">("balances");
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [filters, setFilters] = useState<Record<string, string>>({ q: "", warehouseId: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const wh = new URLSearchParams(window.location.search).get("warehouseId");
    if (wh) {
      queueMicrotask(() => {
        setFilters((prev) => ({ ...prev, warehouseId: wh }));
      });
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = filters.warehouseId
        ? `?warehouseId=${encodeURIComponent(filters.warehouseId)}&limit=100`
        : "?limit=100";
      const [whRes, bRes, mRes] = await Promise.all([
        adminApi("/api/v1/warehouses?limit=100"),
        adminApi(`/api/v1/inventory/balances${qs}`),
        adminApi(`/api/v1/inventory/movements${qs}`),
      ]);
      if (bRes.status === 403 || mRes.status === 403) {
        throw new Error(t("admin.forbidden"));
      }
      if (!bRes.ok || !mRes.ok) {
        throw new Error(t("admin.loadFailed"));
      }
      if (whRes.ok) {
        const wj = (await whRes.json()) as { data?: WarehouseRow[] };
        setWarehouses(Array.isArray(wj.data) ? wj.data : []);
      }
      const bj = (await bRes.json()) as { data?: BalanceRow[] };
      const mj = (await mRes.json()) as { data?: MovementRow[] };
      setBalances(Array.isArray(bj.data) ? bj.data : []);
      setMovements(Array.isArray(mj.data) ? mj.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [filters.warehouseId, t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const filterFields = useMemo<FilterField[]>(
    () => [
      {
        type: "search",
        key: "q",
        label: t("filters.search"),
        placeholder: t("inventory.searchBalancesPlaceholder"),
      },
      {
        type: "select",
        key: "warehouseId",
        label: t("inventory.colWarehouse"),
        placeholder: t("inventory.allWarehouses"),
        options: warehouses.map((w) => ({
          value: w.id,
          label: `${w.code} · ${w.name}`,
        })),
      },
    ],
    [t, warehouses],
  );

  const filteredBalances = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    if (!q) return balances;
    return balances.filter((b) =>
      [b.productName, b.variantSku, b.batchLocalCode, b.warehouseName, b.warehouseCode]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [balances, filters.q]);

  const filteredMovements = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter((m) =>
      [m.productName, m.variantSku, m.batchLocalCode, m.warehouseName, m.warehouseCode]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [movements, filters.q]);

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={t("inventory.balancesTitle")}
        description={t("inventory.balancesSubtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {t("admin.refresh")}
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/trading/stocktakes">{t("nav.stocktakes")}</Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1">
          <button
            type="button"
            onClick={() => setTab("balances")}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              tab === "balances"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("inventory.tabBalances")} ({filteredBalances.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("movements")}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              tab === "movements"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("inventory.tabMovements")} ({filteredMovements.length})
          </button>
        </div>
      </div>

      <ListFilters
        fields={filterFields}
        values={filters}
        onApply={setFilters}
        applyLabel={t("filters.apply")}
        clearLabel={t("filters.clear")}
      />

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>
      ) : tab === "balances" ? (
        filteredBalances.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("inventory.emptyBalances")}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{t("inventory.colProduct")}</th>
                  <th className="px-4 py-2.5 font-medium">{t("inventory.colBatch")}</th>
                  <th className="px-4 py-2.5 font-medium">{t("inventory.colWarehouse")}</th>
                  <th className="px-4 py-2.5 font-medium">{t("inventory.colExpiry")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("inventory.colQuantity")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("catalog.colActions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredBalances.map((row) => (
                  <tr key={`${row.warehouseId}-${row.batchId}`} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">
                        {row.productName ?? t("nav.products")}
                      </p>
                      {row.variantSku ? (
                        <p className="text-xs text-muted-foreground">SKU: {row.variantSku}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {row.batchLocalCode ?? row.batchId.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.warehouseName ?? row.warehouseCode ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.batchExpiresOn ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatNumber(row.quantity)} {row.stockUomName ?? ""}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/trace?batchId=${encodeURIComponent(row.batchId)}`}>
                          {t("catalog.traceLot")}
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredMovements.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("inventory.emptyMovements")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t("inventory.colTime")}</th>
                <th className="px-4 py-2.5 font-medium">{t("inventory.colKind")}</th>
                <th className="px-4 py-2.5 font-medium">{t("inventory.colProduct")}</th>
                <th className="px-4 py-2.5 font-medium">{t("inventory.colBatch")}</th>
                <th className="px-4 py-2.5 font-medium">{t("inventory.colWarehouse")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t("inventory.colDelta")}</th>
                <th className="px-4 py-2.5 text-right font-medium">
                  {t("inventory.colBalanceAfter")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filteredMovements.map((m) => {
                const deltaNum = Number(m.delta);
                const positive = Number.isFinite(deltaNum) && deltaNum >= 0;
                return (
                  <tr key={m.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatWhen(m.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium">{movementKindLabel(m.kind, t)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{m.productName ?? t("nav.products")}</p>
                      {m.variantSku ? (
                        <p className="text-xs text-muted-foreground">SKU: {m.variantSku}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">{m.batchLocalCode ?? m.batchId.slice(0, 8)}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {m.warehouseName ?? m.warehouseCode ?? "—"}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3 text-right tabular-nums font-semibold",
                        positive
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-amber-700 dark:text-amber-300",
                      )}
                    >
                      {positive ? `+${formatNumber(m.delta)}` : formatNumber(m.delta)}{" "}
                      {m.stockUomName ?? ""}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatNumber(m.balanceAfter)} {m.stockUomName ?? ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
