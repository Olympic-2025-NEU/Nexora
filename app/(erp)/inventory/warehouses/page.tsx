// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Modal } from "@/app/components/ui/modal";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { cn } from "@/app/lib/cn";

type WarehouseRow = {
  id: string;
  code: string;
  name: string;
  status: "active" | "archived" | string;
};

export default function InventoryWarehousesPage() {
  const t = useT();
  const [items, setItems] = useState<WarehouseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi("/api/v1/warehouses?limit=100");
      if (res.status === 403) throw new Error(t("admin.forbidden"));
      if (!res.ok) throw new Error(`${t("admin.loadFailed")} (${res.status})`);
      const json = (await res.json()) as { data?: WarehouseRow[] };
      setItems(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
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

  async function createWarehouse(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi("/api/v1/warehouses", {
        method: "POST",
        body: JSON.stringify({ code: code.trim(), name: name.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: WarehouseRow;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error ?? `${t("catalog.createFailed")} (${res.status})`);
      }
      setNotice(
        t("inventory.warehouseCreated").replace("{code}", json.data?.code ?? code.trim()),
      );
      setCode("");
      setName("");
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
        title={t("inventory.warehousesTitle")}
        description={t("inventory.warehousesSubtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {t("admin.refresh")}
            </Button>
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {t("inventory.addWarehouse")}
            </Button>
          </div>
        }
      />

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">
          {notice}
        </p>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("inventory.emptyWarehouses")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t("inventory.warehouseCode")}</th>
                <th className="px-4 py-2.5 font-medium">{t("inventory.warehouseName")}</th>
                <th className="px-4 py-2.5 font-medium">{t("partners.colStatus")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t("catalog.colActions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {items.map((wh) => (
                <tr key={wh.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{wh.code}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{wh.name}</td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-md px-2 py-0.5 text-xs font-medium",
                        wh.status === "active"
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {wh.status === "active"
                        ? t("inventory.statusActive")
                        : t("inventory.statusArchived")}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/inventory/balances?warehouseId=${encodeURIComponent(wh.id)}`}>
                        {t("inventory.viewStock")}
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("inventory.createWarehouseTitle")}
      >
        <form onSubmit={(e) => void createWarehouse(e)} className="space-y-4">
          <div className="grid gap-1.5">
            <Label htmlFor="wh-code">{t("inventory.warehouseCode")}</Label>
            <Input
              id="wh-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t("inventory.warehouseCodePlaceholder")}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wh-name">{t("inventory.warehouseName")}</Label>
            <Input
              id="wh-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("inventory.warehouseNamePlaceholder")}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {t("catalog.cancel")}
            </Button>
            <Button type="submit" disabled={creating || !code.trim() || !name.trim()}>
              {creating ? t("admin.loading") : t("admin.create")}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
