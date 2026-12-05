// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Trash2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Combobox } from "@/app/components/ui/combobox";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { PageHeader } from "@/app/components/ui/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { toastError, toastSuccess } from "@/app/lib/toast";
import { embedDestinationPartner } from "../_lib/destination-partner-note";
import {
  buildLinesForCartItem,
  newLineKey,
  responseError,
  type Balance,
  type Batch,
  type CartLine,
  type IssueDocument,
  type ProductHit,
  type TransferOptions,
  type UomOption,
} from "../_lib/partner-outbound-shared";

export function PartnerOutboundCreateClient() {
  const t = useT();
  const router = useRouter();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [uomsByVariant, setUomsByVariant] = useState<Record<string, UomOption[]>>({});
  const [cart, setCart] = useState<CartLine[]>([]);
  const [defaultWarehouseId, setDefaultWarehouseId] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productSuggestions, setProductSuggestions] = useState<ProductHit[]>([]);
  const [productSearching, setProductSearching] = useState(false);
  const productSearchRef = useRef<HTMLInputElement>(null);
  const [transferPartners, setTransferPartners] = useState<TransferOptions["partners"]>([]);
  const [createPartnerId, setCreatePartnerId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const partnerOptions = useMemo(
    () =>
      transferPartners.map((partner) => ({
        value: partner.id,
        label: partner.displayName,
        keywords: partner.issuerInstanceId,
      })),
    [transferPartners],
  );

  const loadCatalog = useCallback(async () => {
    const [lots, warehousesResult, stocks] = await Promise.all([
      adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/warehouses?limit=100"),
      adminApi("/api/v1/inventory/balances?limit=100"),
    ]);
    if (![lots, warehousesResult, stocks].every((res) => res.ok)) {
      throw new Error(t("admin.loadFailed"));
    }
    setBatches(((await lots.json()).data ?? []) as Batch[]);
    const wh = ((await warehousesResult.json()).data ?? []) as { id: string; name: string }[];
    setWarehouses(wh);
    setDefaultWarehouseId((current) => current || wh[0]?.id || "");
    setBalances(((await stocks.json()).data ?? []) as Balance[]);
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      void loadCatalog().catch((err: Error) => {
        if (!cancelled) {
          setError(err.message);
          toastError(err.message);
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [loadCatalog]);

  useEffect(() => {
    let cancelled = false;
    void adminApi("/api/v1/transfers?options=1")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { data: TransferOptions };
        if (cancelled) return;
        setTransferPartners(body.data.partners ?? []);
        setCreatePartnerId((current) => current || body.data.partners?.[0]?.id || "");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function ensureUoms(variantId: string) {
    if (!variantId || uomsByVariant[variantId]) return;
    const res = await adminApi(`/api/v1/variants/${variantId}/uoms`);
    if (!res.ok) return;
    const rows = ((await res.json()).data ?? []) as UomOption[];
    setUomsByVariant((prev) => ({ ...prev, [variantId]: rows }));
  }

  useEffect(() => {
    const variantIds = cart.map((line) => line.productVariantId).filter(Boolean);
    queueMicrotask(() => {
      for (const variantId of variantIds) void ensureUoms(variantId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.map((l) => l.productVariantId).join(",")]);

  useEffect(() => {
    const q = productQuery.trim();
    if (!q) {
      startTransition(() => {
        setProductSuggestions([]);
        setProductSearching(false);
      });
      return;
    }
    let cancelled = false;
    startTransition(() => {
      setProductSearching(true);
    });
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await adminApi(`/api/v1/products?${new URLSearchParams({ limit: "8", q })}`);
          if (cancelled) return;
          if (!res.ok) {
            setProductSuggestions([]);
            return;
          }
          const rows = ((await res.json()).data ?? []) as ProductHit[];
          setProductSuggestions(rows.filter((p) => p.isActive !== false && p.primaryVariantId));
        } catch {
          if (!cancelled) setProductSuggestions([]);
        } finally {
          if (!cancelled) setProductSearching(false);
        }
      })();
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [productQuery]);

  function addProductFromSearch(product: ProductHit) {
    if (!product.primaryVariantId) return;
    const variantId = product.primaryVariantId;
    const label = `${product.name}${product.primarySku ? ` · ${product.primarySku}` : ""}`;
    setCart((prev) => {
      const existing = prev.find((line) => line.productVariantId === variantId);
      if (existing) {
        return prev.map((line) =>
          line.productVariantId === variantId
            ? { ...line, quantity: String(Number(line.quantity || "0") + 1) }
            : line,
        );
      }
      return [
        ...prev,
        {
          key: newLineKey(),
          productVariantId: variantId,
          productId: product.id,
          productLabel: label,
          warehouseId: defaultWarehouseId || warehouses[0]?.id || "",
          uomId: product.baseUomId ?? "",
          quantity: "1",
        },
      ];
    });
    void ensureUoms(variantId);
    setProductQuery("");
    setProductSuggestions([]);
    productSearchRef.current?.focus();
  }

  function updateCartLine(key: string, patch: Partial<CartLine>) {
    setCart((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function createDraft(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!createPartnerId) throw new Error(t("trading.partnerOutboundRecipientRequired"));
      if (!transferPartners.some((partner) => partner.id === createPartnerId)) {
        throw new Error(t("trading.partnerOutboundNoPartners"));
      }
      if (cart.length === 0) throw new Error(t("trading.partnerOutboundCartEmpty"));
      if (cart.some((line) => !line.warehouseId || !line.uomId || !line.quantity)) {
        throw new Error(t("inbound.linesIncomplete"));
      }
      const lines = (
        await Promise.all(
          cart.map((line) =>
            buildLinesForCartItem(
              line,
              {
                batches,
                balances,
                uoms: uomsByVariant[line.productVariantId] ?? [],
              },
              t,
            ),
          ),
        )
      ).flat();
      const response = await adminApi("/api/v1/issues", {
        method: "POST",
        body: JSON.stringify({
          purpose: "partner_transfer" as const,
          note: embedDestinationPartner(undefined, createPartnerId),
          lines,
        }),
      });
      if (!response.ok) throw await responseError(response, t);
      const doc = (await response.json()).data as IssueDocument;
      toastSuccess(t("trading.partnerOutboundToastCreated"));
      router.push(`/trading/partner-outbound/${doc.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : t("admin.loadFailed");
      setError(message);
      toastError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={t("trading.partnerOutboundCreateIssue")}
        description={t("trading.partnerOutboundHint")}
        actions={
          <Button type="button" variant="outline" asChild>
            <Link href="/trading/partner-outbound">{t("trading.partnerOutboundBackToList")}</Link>
          </Button>
        }
      />

      <form onSubmit={createDraft} className="w-full space-y-4">
        <div className="grid w-full gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-start">
          <div className="min-w-0 space-y-1.5">
            <Label>{t("trading.partnerOutboundRecipient")}</Label>
            <Combobox
              className="h-9 w-full"
              value={createPartnerId}
              onChange={setCreatePartnerId}
              options={partnerOptions}
              placeholder={t("trading.partnerOutboundRecipient")}
              emptyLabel="—"
              emptyValue="__none__"
              searchPlaceholder={t("trading.partnerOutboundPartnerSearch")}
              disabled={busy}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t("inbound.colWarehouse")}</Label>
            <Select
              value={defaultWarehouseId || "__none__"}
              onValueChange={(v) => {
                const next = v === "__none__" ? "" : v;
                setDefaultWarehouseId(next);
                setCart((rows) =>
                  rows.map((row) => (row.warehouseId ? row : { ...row, warehouseId: next })),
                );
              }}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder={t("inbound.pickWarehouse")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{t("inbound.pickWarehouse")}</SelectItem>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p
            className={
              warehouses.length === 0
                ? "text-xs text-destructive sm:col-span-2"
                : "text-xs text-muted-foreground sm:col-span-2"
            }
            role={warehouses.length === 0 ? "status" : undefined}
          >
            {warehouses.length === 0
              ? t("trading.issueNoWarehouse")
              : transferPartners.length
                ? t("trading.partnerOutboundRecipientHint")
                : t("trading.partnerOutboundNoPartners")}
          </p>
        </div>

        <div className="relative w-full space-y-1.5">
          <Label htmlFor="outbound-product-search">{t("inbound.colProduct")}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              ref={productSearchRef}
              id="outbound-product-search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (productSuggestions[0]) addProductFromSearch(productSuggestions[0]);
                }
              }}
              placeholder={t("inbound.productSearch")}
              className="h-9 pl-9"
              autoComplete="off"
            />
          </div>
          {productSearching ? (
            <p className="text-xs text-muted-foreground">{t("admin.loading")}</p>
          ) : null}
          {productSuggestions.length > 0 ? (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-card shadow-md">
              {productSuggestions.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => addProductFromSearch(p)}
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {p.primarySku || p.primaryBarcode || p.primaryVariantId?.slice(0, 8)}
                      {p.baseUomName ? ` · ${p.baseUomName}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted-foreground">{t("trading.lotAutoHint")}</p>
        </div>

        <div className="w-full space-y-2">
          <h2 className="text-sm font-semibold">{t("inbound.linesTitle")}</h2>
          {cart.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              {t("trading.partnerOutboundCartEmpty")}
            </p>
          ) : (
            <div className="w-full overflow-x-auto rounded-lg border border-border">
              <table className="w-full table-fixed text-left text-sm">
                <colgroup>
                  <col />
                  <col className="w-[8rem]" />
                  <col className="w-[6.5rem]" />
                  <col className="w-[11rem]" />
                  <col className="w-12" />
                </colgroup>
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("inbound.colProduct")}</th>
                    <th className="px-3 py-2 font-medium">{t("inbound.colUom")}</th>
                    <th className="px-3 py-2 font-medium">{t("inbound.colQty")}</th>
                    <th className="px-3 py-2 font-medium">{t("inbound.colWarehouse")}</th>
                    <th className="px-2 py-2">
                      <span className="sr-only">{t("admin.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((line) => {
                    const uoms = uomsByVariant[line.productVariantId] ?? [];
                    return (
                      <tr key={line.key} className="border-b border-border/70 last:border-0">
                        <td className="px-3 py-2.5 align-middle">
                          <p className="truncate font-medium">{line.productLabel}</p>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <Select
                            value={line.uomId || "__none__"}
                            onValueChange={(v) =>
                              updateCartLine(line.key, { uomId: v === "__none__" ? "" : v })
                            }
                            onOpenChange={(open) => {
                              if (open) void ensureUoms(line.productVariantId);
                            }}
                          >
                            <SelectTrigger className="h-8" aria-label={t("inbound.colUom")}>
                              <SelectValue placeholder={t("inbound.colUom")} />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">{t("inbound.colUom")}</SelectItem>
                              {uoms.map((u) => (
                                <SelectItem key={u.uomId} value={u.uomId}>
                                  {u.name ?? u.code ?? u.uomId.slice(0, 8)}
                                  {u.isStockKeeping ? " *" : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <Input
                            className="h-8"
                            value={line.quantity}
                            aria-label={t("inbound.colQty")}
                            onChange={(e) => updateCartLine(line.key, { quantity: e.target.value })}
                          />
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <Select
                            value={line.warehouseId || "__none__"}
                            onValueChange={(v) =>
                              updateCartLine(line.key, {
                                warehouseId: v === "__none__" ? "" : v,
                              })
                            }
                          >
                            <SelectTrigger className="h-8" aria-label={t("inbound.colWarehouse")}>
                              <SelectValue placeholder={t("inbound.pickWarehouse")} />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">{t("inbound.pickWarehouse")}</SelectItem>
                              {warehouses.map((w) => (
                                <SelectItem key={w.id} value={w.id}>
                                  {w.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-2 py-2.5 align-middle">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            aria-label={t("pos.removeLine")}
                            onClick={() =>
                              setCart((rows) => rows.filter((r) => r.key !== line.key))
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
            {error === t("trading.partnerOutboundQualityBlocked") ? (
              <>
                {" "}
                <Link className="underline" href="/batches">
                  {t("trading.partnerOutboundReviewLots")}
                </Link>
              </>
            ) : null}
          </p>
        ) : null}

        <div className="flex w-full justify-end">
          <Button disabled={busy || cart.length === 0} type="submit">
            {t("trading.partnerOutboundCreateIssue")}
          </Button>
        </div>
      </form>
    </section>
  );
}
