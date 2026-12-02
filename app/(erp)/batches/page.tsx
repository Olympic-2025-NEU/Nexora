// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Combobox } from "@/app/components/ui/combobox";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { ListFilters, type FilterField } from "@/app/components/ui/list-filters";
import { Modal } from "@/app/components/ui/modal";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { cn } from "@/app/lib/cn";

type Batch = {
  id: string;
  productId: string;
  productVariantId: string;
  productName?: string;
  variantSku?: string | null;
  variantBarcode?: string | null;
  localCode: string;
  qualityStatus: string;
  expiresOn?: string;
};

type VariantOpt = { value: string; label: string };

function qualityBadge(status: string, t: (k: string) => string) {
  switch (status) {
    case "available":
      return {
        label: t("catalog.qualityAvailable"),
        cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
      };
    case "inspect":
      return {
        label: t("catalog.qualityInspect"),
        cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
      };
    case "restricted":
      return {
        label: t("catalog.qualityRestricted"),
        cls: "bg-destructive/15 text-destructive",
      };
    default:
      return { label: status, cls: "bg-muted text-muted-foreground" };
  }
}

export default function CatalogBatchesPage() {
  const t = useT();
  const [items, setItems] = useState<Batch[]>([]);
  const [variants, setVariants] = useState<VariantOpt[]>([]);
  const [filters, setFilters] = useState<Record<string, string>>({ q: "", status: "" });
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [productVariantId, setProductVariantId] = useState("");
  const [localCode, setLocalCode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (filters.q.trim()) qs.set("q", filters.q.trim());
      if (filters.status) qs.set("status", filters.status);

      const [batchRes, prodRes] = await Promise.all([
        adminApi(`/api/v1/batches?${qs}`),
        adminApi("/api/v1/products?limit=100"),
      ]);
      if (batchRes.status === 403) throw new Error(t("admin.forbidden"));
      if (!batchRes.ok) throw new Error(`${t("admin.loadFailed")} (${batchRes.status})`);
      const batchJson = (await batchRes.json()) as { data?: Batch[] };
      setItems(Array.isArray(batchJson.data) ? batchJson.data : []);

      if (prodRes.ok) {
        const prodJson = (await prodRes.json()) as {
          data?: {
            id: string;
            name: string;
            primaryVariantId?: string | null;
            primarySku?: string | null;
            primaryBarcode?: string | null;
          }[];
        };
        const opts: VariantOpt[] = (prodJson.data ?? [])
          .filter((p) => Boolean(p.primaryVariantId))
          .map((p) => ({
            value: p.primaryVariantId!,
            label: `${p.name}${p.primarySku ? ` · ${p.primarySku}` : p.primaryBarcode ? ` · ${p.primaryBarcode}` : ""}`,
          }));
        setVariants(opts);
        setProductVariantId((prev) => prev || opts[0]?.value || "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [filters.q, filters.status, t]);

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
        placeholder: t("catalog.searchBatchesPlaceholder"),
      },
      {
        type: "select",
        key: "status",
        label: t("catalog.colQuality"),
        placeholder: t("catalog.allQualities"),
        options: [
          { value: "available", label: t("catalog.qualityAvailable") },
          { value: "inspect", label: t("catalog.qualityInspect") },
          { value: "restricted", label: t("catalog.qualityRestricted") },
        ],
      },
    ],
    [t],
  );

  async function createBatch(e: FormEvent) {
    e.preventDefault();
    if (!productVariantId || !localCode.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await adminApi("/api/v1/batches", {
        method: "POST",
        body: JSON.stringify({
          productVariantId,
          localCode: localCode.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(
          `${t("catalog.createFailed")} (${res.status}${json.error ? `: ${json.error}` : ""})`,
        );
      }
      setLocalCode("");
      setCreateOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("catalog.createFailed"));
    } finally {
      setCreating(false);
    }
  }

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={t("admin.batchesTitle")}
        description={t("catalog.batchesHint")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {t("admin.refresh")}
            </Button>
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {t("catalog.createBatch")}
            </Button>
          </div>
        }
      />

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
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("admin.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t("catalog.colLocalCode")}</th>
                <th className="px-4 py-2.5 font-medium">{t("inventory.colProduct")}</th>
                <th className="px-4 py-2.5 font-medium">{t("catalog.colExpiry")}</th>
                <th className="px-4 py-2.5 font-medium">{t("catalog.colQuality")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t("catalog.colActions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {items.map((b) => {
                const badge = qualityBadge(b.qualityStatus, t);
                return (
                  <tr key={b.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">{b.localCode}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">
                        {b.productName ?? t("nav.products")}
                      </p>
                      {b.variantSku ? (
                        <p className="text-xs text-muted-foreground">SKU: {b.variantSku}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{b.expiresOn ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex rounded-md px-2 py-0.5 text-xs font-medium",
                          badge.cls,
                        )}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/trace?batchId=${encodeURIComponent(b.id)}`}>
                          {t("catalog.traceLot")}
                        </Link>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("catalog.createBatch")}
      >
        <form onSubmit={(e) => void createBatch(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("catalog.colVariant")}</Label>
            <Combobox
              options={variants}
              value={productVariantId}
              onChange={setProductVariantId}
              placeholder={t("catalog.colVariant")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="local-code">{t("catalog.colLocalCode")}</Label>
            <Input
              id="local-code"
              value={localCode}
              onChange={(e) => setLocalCode(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {t("catalog.cancel")}
            </Button>
            <Button type="submit" disabled={creating || !productVariantId || !localCode.trim()}>
              {creating ? t("admin.loading") : t("admin.create")}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
