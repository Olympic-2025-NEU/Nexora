// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { ListFilters, type FilterField } from "@/app/components/ui/list-filters";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { useRefreshOnFocus } from "@/app/lib/use-refresh-on-focus";

type InboundRow = {
  id: string;
  documentNumber: string;
  sourceKind: "local" | "nexora";
  status: string;
  counterpartyLabel: string | null;
  createdAt: string;
  confirmedAt: string | null;
  href: string;
};

type PendingLot = {
  quantity: string;
  unit: string;
  display?: {
    uomName?: string | null;
    uomCode?: string | null;
  };
};

type PendingAnnouncement = {
  messageId: string;
  issuerInstanceId: string;
  sourceDocument: { id: string };
  lots: PendingLot[];
  receivingStatus?: string;
  partnerDisplayName?: string | null;
  partnerCode?: string | null;
};

const EMPTY_FILTERS: Record<string, string> = { q: "", sourceKind: "", status: "" };

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(d);
  } catch {
    return iso;
  }
}

function statusLabel(status: string, t: (key: string) => string): string {
  if (status === "draft") return t("inbound.statusDraft");
  if (status === "pending_approval") return t("inbound.statusPendingApproval");
  if (status === "approved") return t("inbound.statusApproved");
  if (status === "rejected") return t("inbound.statusRejected");
  if (status === "confirmed") return t("inbound.statusConfirmed");
  if (status === "cancelled") return t("inbound.statusCancelled");
  return status;
}

function lotUnitLabel(lot: PendingLot, t: (key: string) => string): string {
  const named = lot.display?.uomName?.trim() || lot.display?.uomCode?.trim();
  if (named) return named;
  if (lot.unit === "KG") return t("inbound.unitKg");
  if (lot.unit === "L") return t("inbound.unitLitre");
  return t("inbound.unitCount");
}

function sentQtyLabel(lots: PendingAnnouncement["lots"], t: (key: string) => string): string {
  if (!lots.length) return "—";
  return lots.map((lot) => `${lot.quantity} ${lotUnitLabel(lot, t)}`).join(", ");
}

export function InboundIndexClient() {
  const t = useT();
  const [items, setItems] = useState<InboundRow[]>([]);
  const [pending, setPending] = useState<PendingAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>(EMPTY_FILTERS);

  const filterFields = useMemo<FilterField[]>(
    () => [
      {
        type: "search",
        key: "q",
        label: t("filters.search"),
        placeholder: t("inbound.searchPlaceholder"),
      },
      {
        type: "select",
        key: "sourceKind",
        label: t("inbound.colSource"),
        placeholder: t("inbound.allSources"),
        options: [
          { value: "local", label: t("inbound.sourceLocal") },
          { value: "nexora", label: t("inbound.sourceNexora") },
        ],
      },
      {
        type: "select",
        key: "status",
        label: t("trading.status"),
        placeholder: t("trading.allStatuses"),
        options: [
          { value: "draft", label: t("inbound.statusDraft") },
          { value: "pending_approval", label: t("inbound.statusPendingApproval") },
          { value: "approved", label: t("inbound.statusApproved") },
          { value: "rejected", label: t("inbound.statusRejected") },
          { value: "confirmed", label: t("inbound.statusConfirmed") },
          { value: "cancelled", label: t("inbound.statusCancelled") },
        ],
      },
    ],
    [t],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (filters.sourceKind) qs.set("sourceKind", filters.sourceKind);
      if (filters.status) qs.set("status", filters.status);
      if (filters.q.trim()) qs.set("q", filters.q.trim());
      const res = await adminApi(`/api/v1/inbound${qs.toString() ? `?${qs}` : ""}`);
      if (res.status === 403) throw new Error(t("admin.forbidden"));
      if (!res.ok) throw new Error(`${t("inbound.loadFailed")} (${res.status})`);
      setItems(((await res.json()).data as InboundRow[]) ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbound.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [filters, t]);

  const loadPending = useCallback(async () => {
    setPendingLoading(true);
    setPendingError(null);
    try {
      const res = await adminApi("/api/v1/receivings?options=1");
      if (res.status === 403) throw new Error(t("admin.forbidden"));
      if (!res.ok) throw new Error(`${t("inbound.optionsFailed")} (${res.status})`);
      const data = (await res.json()).data as { messages?: PendingAnnouncement[] };
      setPending(
        (data.messages ?? []).filter((row) => (row.receivingStatus ?? "pending_receipt") === "pending_receipt"),
      );
    } catch (err) {
      setPendingError(err instanceof Error ? err.message : t("inbound.optionsFailed"));
      setPending([]);
    } finally {
      setPendingLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        void load();
        void loadPending();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, loadPending]);

  useRefreshOnFocus(() => {
    void load();
    void loadPending();
  });

  return (
    <section className="w-full space-y-4">
      <PageHeader
        title={t("inbound.title")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/suppliers">{t("suppliers.title")}</Link>
            </Button>
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/inbound/new?kind=local">
                <Plus className="h-4 w-4" />
                {t("inbound.createLocal")}
              </Link>
            </Button>
            <Button type="button" asChild>
              <Link href="/trading/inbound/new?kind=nexora">
                <Plus className="h-4 w-4" />
                {t("inbound.createNexora")}
              </Link>
            </Button>
          </div>
        }
      />

      <section className="w-full space-y-2">
        <div>
          <h2 className="text-sm font-semibold">{t("inbound.pendingTitle")}</h2>
          <p className="text-xs text-muted-foreground">{t("inbound.pendingHint")}</p>
        </div>
        {pendingError ? <p className="text-sm text-destructive">{pendingError}</p> : null}
        {pendingLoading ? (
          <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>
        ) : pending.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {t("inbound.pendingEmpty")}
          </p>
        ) : (
          <div className="w-full overflow-x-auto rounded-lg border border-border">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[28%]" />
                <col className="w-[28%]" />
                <col className="w-[22%]" />
                <col className="w-[22%]" />
              </colgroup>
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("inbound.colCounterparty")}</th>
                  <th className="px-3 py-2 font-medium">{t("inbound.colTransfer")}</th>
                  <th className="px-3 py-2 font-medium">{t("inbound.sentQty")}</th>
                  <th className="px-3 py-2 font-medium">{t("inbound.colAction")}</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((row) => (
                  <tr key={row.messageId} className="border-b border-border/70 last:border-0">
                    <td className="px-3 py-2.5 align-middle">
                      {row.partnerDisplayName || row.partnerCode || row.issuerInstanceId}
                    </td>
                    <td className="px-3 py-2.5 align-middle font-mono text-xs text-muted-foreground">
                      {row.sourceDocument.id.slice(0, 8)}
                    </td>
                    <td className="px-3 py-2.5 align-middle tabular-nums">
                      {sentQtyLabel(row.lots, t)}
                    </td>
                    <td className="px-3 py-2.5 align-middle">
                      <Button type="button" size="sm" asChild>
                        <Link
                          href={`/trading/inbound/new?kind=nexora&messageId=${encodeURIComponent(row.messageId)}`}
                        >
                          {t("inbound.processPending")}
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ListFilters
        fields={filterFields}
        values={filters}
        onApply={setFilters}
      />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("inbound.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">{t("inbound.colNumber")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inbound.colSource")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inbound.colCounterparty")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inbound.colStatus")}</th>
                <th className="px-3 py-2.5 font-medium">{t("inbound.colCreated")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={`${row.sourceKind}-${row.id}`} className="border-b border-border/70">
                  <td className="px-3 py-2.5">
                    <Link className="font-medium underline-offset-2 hover:underline" href={row.href}>
                      {row.documentNumber}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    {row.sourceKind === "local"
                      ? t("inbound.sourceLocal")
                      : t("inbound.sourceNexora")}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {row.counterpartyLabel || "—"}
                  </td>
                  <td className="px-3 py-2.5">{statusLabel(row.status, t)}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{formatWhen(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
