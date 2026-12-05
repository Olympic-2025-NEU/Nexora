// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Store } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { cn } from "@/app/lib/cn";

type OrderLine = {
  id: string;
  productId: string;
  productName: string | null;
  productVariantId: string;
  variantSku: string | null;
  quantity: string;
  lineTotal: string;
  uomName: string | null;
};

type OrderRow = {
  id: string;
  orderNumber: string;
  status: string;
  currency: string;
  totalAmount: string;
  paidAmount: string;
  soldAt: string;
  customerDisplayName: string | null;
  lines: OrderLine[];
};

type BalanceAlertRow = {
  warehouseId: string;
  warehouseCode: string | null;
  warehouseName: string | null;
  batchId: string;
  batchLocalCode: string | null;
  productName: string | null;
  variantSku: string | null;
  batchExpiresOn: string | null;
  batchQualityStatus: string | null;
  quantity: string;
  stockUomName: string | null;
};

type ApprovalRow = {
  approvalRequestId: string;
  documentId: string;
  documentNumber: string;
  ageSeconds: number;
};

type PeriodKey = "all" | "today" | "7d" | "30d";

function formatWhen(iso: string): string {
  const d = Date.parse(iso);
  if (!Number.isFinite(d)) return iso;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(d));
  } catch {
    return iso;
  }
}

function formatMoney(value: number, currency = "VND"): string {
  try {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "VND" ? 0 : 2,
    }).format(value);
  } catch {
    return String(value);
  }
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(value);
}

function orderStatusBadge(status: string, t: (key: string) => string) {
  switch (status) {
    case "fulfilled":
      return {
        label: t("orders.statusFulfilled"),
        cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
      };
    case "paid":
      return {
        label: t("orders.statusPaid"),
        cls: "bg-teal-500/15 text-teal-800 dark:text-teal-300",
      };
    case "draft":
      return {
        label: t("orders.statusDraft"),
        cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
      };
    case "cancelled":
      return {
        label: t("orders.statusCancelled"),
        cls: "bg-muted text-muted-foreground",
      };
    default:
      return {
        label: status,
        cls: "bg-muted text-muted-foreground",
      };
  }
}

export function DashboardClient() {
  const t = useT();
  const [nowTs] = useState(() => Date.now());
  const [period, setPeriod] = useState<PeriodKey>("all");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [balances, setBalances] = useState<BalanceAlertRow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, balancesRes, approvalsRes] = await Promise.all([
        adminApi("/api/v1/orders?limit=50"),
        adminApi("/api/v1/inventory/balances?limit=100"),
        adminApi("/api/v1/approvals/inbox"),
      ]);

      if (!ordersRes.ok && ordersRes.status !== 403) {
        throw new Error(t("dashboard.loadSalesFailed"));
      }
      if (ordersRes.ok) {
        const body = (await ordersRes.json()) as { data?: OrderRow[] };
        setOrders(Array.isArray(body.data) ? body.data : []);
      } else {
        setOrders([]);
      }

      if (balancesRes.ok) {
        const body = (await balancesRes.json()) as { data?: BalanceAlertRow[] };
        setBalances(Array.isArray(body.data) ? body.data : []);
      } else {
        setBalances([]);
      }

      if (approvalsRes.ok) {
        const body = (await approvalsRes.json()) as { data?: ApprovalRow[] };
        setApprovals(Array.isArray(body.data) ? body.data : []);
      } else {
        setApprovals([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("dashboard.loadSalesFailed"));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const filteredOrders = useMemo(() => {
    if (period === "all") return orders;
    const startOfToday = new Date(nowTs);
    startOfToday.setHours(0, 0, 0, 0);
    const cutoff =
      period === "today"
        ? startOfToday.getTime()
        : period === "7d"
          ? nowTs - 7 * 86_400_000
          : nowTs - 30 * 86_400_000;
    return orders.filter((o) => {
      const ts = Date.parse(o.soldAt);
      return Number.isFinite(ts) && ts >= cutoff;
    });
  }, [nowTs, orders, period]);

  const kpis = useMemo(() => {
    let revenue = 0;
    let completed = 0;
    let currency = "VND";
    for (const o of filteredOrders) {
      if (o.currency) currency = o.currency;
      if (o.status === "paid" || o.status === "fulfilled") {
        completed += 1;
        const val = Number.parseFloat(o.totalAmount);
        if (Number.isFinite(val)) revenue += val;
      }
    }
    return {
      revenue,
      currency,
      completed,
      total: filteredOrders.length,
    };
  }, [filteredOrders]);

  const recentOrders = useMemo(() => filteredOrders.slice(0, 6), [filteredOrders]);

  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        productName: string;
        variantSku: string | null;
        uomName: string;
        quantity: number;
        revenue: number;
      }
    >();
    for (const order of filteredOrders) {
      if (order.status === "cancelled" || order.status === "draft") continue;
      for (const line of order.lines ?? []) {
        const qty = Number.parseFloat(line.quantity);
        const total = Number.parseFloat(line.lineTotal);
        if (!Number.isFinite(qty)) continue;
        const key = line.productVariantId;
        const prev = map.get(key);
        if (prev) {
          prev.quantity += qty;
          prev.revenue += Number.isFinite(total) ? total : 0;
        } else {
          map.set(key, {
            key,
            productName: line.productName ?? t("nav.products"),
            variantSku: line.variantSku,
            uomName: line.uomName ?? "",
            quantity: qty,
            revenue: Number.isFinite(total) ? total : 0,
          });
        }
      }
    }
    return [...map.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  }, [filteredOrders, t]);

  const positiveLotsCount = useMemo(
    () => balances.filter((b) => Number.parseFloat(b.quantity) > 0).length,
    [balances],
  );

  const lotAlerts = useMemo(() => {
    const soonLimit = nowTs + 30 * 86_400_000;
    return balances
      .filter((b) => {
        if (Number.parseFloat(b.quantity) <= 0) return false;
        if (b.batchQualityStatus === "inspect" || b.batchQualityStatus === "restricted") return true;
        if (b.batchExpiresOn) {
          const exp = Date.parse(b.batchExpiresOn);
          if (Number.isFinite(exp) && exp <= soonLimit) return true;
        }
        return false;
      })
      .slice(0, 5);
  }, [balances, nowTs]);

  const periods: { key: PeriodKey; label: string }[] = [
    { key: "all", label: t("dashboard.periodAll") },
    { key: "today", label: t("dashboard.periodToday") },
    { key: "7d", label: t("dashboard.period7d") },
    { key: "30d", label: t("dashboard.period30d") },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("dashboard.title")}
        description={t("dashboard.subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
              {periods.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    period === p.key
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/orders/new">
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {t("dashboard.quickNewOrder")}
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/pos">
                <Store className="mr-1.5 h-3.5 w-3.5" />
                {t("dashboard.quickPos")}
              </Link>
            </Button>
          </div>
        }
      />

      <section
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        data-purpose="kpi-metrics-grid"
        aria-label={t("dashboard.kpiSection")}
      >
        <article className="rounded-lg border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("dashboard.revenue")}
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "…" : formatMoney(kpis.revenue, kpis.currency)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">{t("dashboard.revenueHint")}</p>
        </article>
        <article className="rounded-lg border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("dashboard.recentOrdersCount")}
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "…" : kpis.total}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("dashboard.recentOrdersHint")
              .replace("{completed}", String(kpis.completed))
              .replace("{total}", String(kpis.total))}
          </p>
        </article>
        <article className="rounded-lg border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("dashboard.activeStockLots")}
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "…" : positiveLotsCount}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">{t("dashboard.activeStockLotsHint")}</p>
        </article>
        <article className="rounded-lg border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("dashboard.actionNeeded")}
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "…" : approvals.length + lotAlerts.length}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("dashboard.actionNeededHint")
              .replace("{approvals}", String(approvals.length))
              .replace("{alerts}", String(lotAlerts.length))}
          </p>
        </article>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="text-sm font-semibold">{t("dashboard.recentOrders")}</h2>
            <Link href="/orders" className="text-xs font-medium text-primary hover:underline">
              {t("dashboard.viewAll")}
            </Link>
          </div>
          <div className="px-5 py-3">
            {loading ? (
              <p className="text-sm text-muted-foreground">{t("dashboard.loading")}</p>
            ) : error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : recentOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("dashboard.emptyOrders")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentOrders.map((order) => {
                  const badge = orderStatusBadge(order.status, t);
                  return (
                    <li key={order.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <Link
                          href={`/orders/${order.id}`}
                          className="truncate text-sm font-medium text-primary hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {formatWhen(order.soldAt)} ·{" "}
                          {order.customerDisplayName ?? t("dashboard.walkInCustomer")}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="tabular-nums text-sm font-medium">
                          {formatMoney(Number(order.totalAmount) || 0, order.currency)}
                        </span>
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[11px] font-medium",
                            badge.cls,
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="text-sm font-semibold">{t("dashboard.topProducts")}</h2>
            <Link href="/products" className="text-xs font-medium text-primary hover:underline">
              {t("dashboard.viewAll")}
            </Link>
          </div>
          <div className="px-5 py-3">
            {loading ? (
              <p className="text-sm text-muted-foreground">{t("dashboard.loading")}</p>
            ) : topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("dashboard.emptyTopProducts")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {topProducts.map((row) => (
                  <li key={row.key} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {row.productName}
                      </p>
                      {row.variantSku ? (
                        <p className="truncate text-xs text-muted-foreground">
                          SKU: {row.variantSku}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tabular-nums text-sm font-semibold">
                        {formatNumber(row.quantity)} {row.uomName}
                      </p>
                      <p className="tabular-nums text-xs text-muted-foreground">
                        {formatMoney(row.revenue, kpis.currency)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section id="reports" className="scroll-mt-20 space-y-3">
        <h2 className="text-sm font-semibold">{t("dashboard.alertsTitle")}</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <article className="rounded-lg border border-border bg-card shadow-sm">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h3 className="text-sm font-semibold">{t("dashboard.expiringLotsTitle")}</h3>
              <Link
                href="/inventory/balances"
                className="text-xs font-medium text-primary hover:underline"
              >
                {t("dashboard.openInventory")}
              </Link>
            </div>
            <div className="px-5 py-3">
              {lotAlerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("dashboard.expiringLotsEmpty")}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {lotAlerts.map((b) => (
                    <li
                      key={`${b.warehouseId}-${b.batchId}`}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {b.productName ?? t("nav.products")}
                          {b.batchLocalCode ? ` · ${b.batchLocalCode}` : ""}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {b.warehouseName ?? b.warehouseCode ?? ""}
                          {b.batchExpiresOn
                            ? ` · ${t("dashboard.expiresOn").replace("{date}", b.batchExpiresOn)}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {b.batchQualityStatus === "inspect" ? (
                          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                            {t("dashboard.qualityInspect")}
                          </span>
                        ) : b.batchQualityStatus === "restricted" ? (
                          <span className="rounded-md bg-destructive/15 px-2 py-0.5 text-xs font-medium text-destructive">
                            {t("dashboard.qualityRestricted")}
                          </span>
                        ) : null}
                        <span className="tabular-nums font-medium">
                          {formatNumber(Number(b.quantity) || 0)} {b.stockUomName ?? ""}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>

          <article className="rounded-lg border border-border bg-card shadow-sm">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h3 className="text-sm font-semibold">{t("dashboard.pendingApprovalsTitle")}</h3>
              <Link
                href="/trading/approvals"
                className="text-xs font-medium text-primary hover:underline"
              >
                {t("dashboard.openApprovals")}
              </Link>
            </div>
            <div className="px-5 py-3">
              {approvals.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("dashboard.pendingApprovalsEmpty")}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {approvals.slice(0, 5).map((task) => (
                    <li
                      key={task.approvalRequestId}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <Link
                        href="/trading/approvals"
                        className="font-medium text-primary hover:underline"
                      >
                        {task.documentNumber}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {Math.max(1, Math.floor(task.ageSeconds / 60))}m
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
