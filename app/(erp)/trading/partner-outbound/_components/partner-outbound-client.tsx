// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/app/components/ui/button";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";

type Document = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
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
type Batch = { id: string; productVariantId: string; localCode: string; expiresOn?: string };
type Variant = { id: string; label: string };
type Balance = { warehouseId: string; batchId: string; quantity: string };
type Uom = { uomId: string; factorToStockUom: string; isStockKeeping: boolean };
type IssueSourceOption = {
  sourceLineId: string;
  documentNumber: string;
  documentType: string;
  availableQuantity: string;
  uomId: string;
};
type TransferOptions = {
  issues: { id: string; documentNumber: string }[];
  partners: { id: string; displayName: string; issuerInstanceId: string }[];
};

async function responseError(response: Response) {
  const body = (await response.json()) as {
    error?: string;
    details?: { requested: string; available: string };
  };
  if (response.status === 409) return new Error("Document changed — reload. " + (body.error ?? ""));
  if (body.error === "INSUFFICIENT_STOCK" && body.details) {
    return new Error(`Insufficient stock: need ${body.details.requested}, have ${body.details.available}`);
  }
  return new Error(`${body.error ?? "Request failed"} (${response.status})`);
}

function parseQty(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  return Math.round(n * 1000) / 1000;
}

export function PartnerOutboundClient() {
  const t = useT();
  const [docs, setDocs] = useState<Document[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [uoms, setUoms] = useState<Uom[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [issueSources, setIssueSources] = useState<IssueSourceOption[]>([]);
  const [sourceRows, setSourceRows] = useState<{ sourceLineId: string; quantity: string }[]>([]);
  const [nextSourceCursor, setNextSourceCursor] = useState<string | null>(null);
  const [variantId, setVariantId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [manualLot, setManualLot] = useState(false);
  const [warehouseId, setWarehouseId] = useState("");
  const [uomId, setUomId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [selected, setSelected] = useState<Document | null>(null);
  const [transferEligible, setTransferEligible] = useState(false);
  const [transferPartners, setTransferPartners] = useState<TransferOptions["partners"]>([]);
  const [destinationPartnerId, setDestinationPartnerId] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [error, setError] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const partnerDocs = useMemo(
    () => docs.filter((d) => d.purpose === "partner_transfer"),
    [docs],
  );

  const load = useCallback(async () => {
    const [list, products, lots, warehousesResult, stocks] = await Promise.all([
      adminApi("/api/v1/issues"),
      adminApi("/api/v1/products?limit=50"),
      adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/warehouses?limit=100"),
      adminApi("/api/v1/inventory/balances?limit=100"),
    ]);
    if (![list, products, lots, warehousesResult, stocks].every((res) => res.ok)) {
      throw new Error(t("admin.loadFailed"));
    }
    setDocs(((await list.json()).data ?? []) as Document[]);
    const productsData = (await products.json()).data as { id: string; name: string }[];
    const variantPages = await Promise.all(
      productsData.map(async (product) => {
        const response = await adminApi(`/api/v1/products/${product.id}/variants`);
        if (!response.ok) return [];
        return ((await response.json()).data as { id: string; sku: string | null }[]).map(
          (variant) => ({
            id: variant.id,
            label: `${product.name} · ${variant.sku ?? variant.id.slice(0, 8)}`,
          }),
        );
      }),
    );
    setVariants(variantPages.flat());
    setBatches(((await lots.json()).data ?? []) as Batch[]);
    setWarehouses(((await warehousesResult.json()).data ?? []) as { id: string; name: string }[]);
    setBalances(((await stocks.json()).data ?? []) as Balance[]);
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load().catch((err: Error) => setError(err.message));
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!variantId) return;
    void adminApi(`/api/v1/variants/${variantId}/uoms`)
      .then(async (response) => {
        if (!response.ok) throw new Error(t("admin.loadFailed"));
        const rows = ((await response.json()).data ?? []) as Uom[];
        setUoms(rows);
        setUomId(rows.find((row) => row.isStockKeeping)?.uomId ?? "");
      })
      .catch((err: Error) => setError(err.message));
  }, [variantId, t]);

  useEffect(() => {
    if (!batchId || !warehouseId) return;
    let cancelled = false;
    void adminApi(`/api/v1/lots/${batchId}/issue-sources?warehouseId=${warehouseId}`)
      .then(async (response) => {
        if (!response.ok) throw await responseError(response);
        const body = (await response.json()) as {
          data: IssueSourceOption[];
          page: { nextCursor: string | null };
        };
        if (!cancelled) {
          setIssueSources(body.data);
          setNextSourceCursor(body.page.nextCursor);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [batchId, warehouseId]);

  useEffect(() => {
    const ready = selected?.status === "confirmed" && selected.purpose === "partner_transfer";
    if (!ready || !selected) {
      setTransferEligible(false);
      setTransferPartners([]);
      setDestinationPartnerId("");
      return;
    }
    let cancelled = false;
    void adminApi("/api/v1/transfers?options=1")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { data: TransferOptions };
        if (!cancelled) {
          setTransferEligible(body.data.issues.some((row) => row.id === selected.id));
          setTransferPartners(body.data.partners ?? []);
          setDestinationPartnerId((current) => current || body.data.partners?.[0]?.id || "");
        }
      })
      .catch(() => {
        if (!cancelled) setTransferEligible(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  async function moreSources() {
    if (!nextSourceCursor) return;
    try {
      const response = await adminApi(
        `/api/v1/lots/${batchId}/issue-sources?warehouseId=${warehouseId}&cursor=${nextSourceCursor}`,
      );
      if (!response.ok) throw await responseError(response);
      const body = (await response.json()) as {
        data: IssueSourceOption[];
        page: { nextCursor: string | null };
      };
      setIssueSources((previous) => [...previous, ...body.data]);
      setNextSourceCursor(body.page.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    }
  }

  async function createDraft(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const qty = parseQty(quantity);
      if (!Number.isFinite(qty)) throw new Error("Invalid quantity");
      const variantBatches = batches
        .filter((row) => row.productVariantId === variantId)
        .map((row) => ({
          ...row,
          balance: parseQty(
            balances.find((b) => b.batchId === row.id && b.warehouseId === warehouseId)?.quantity ?? "0",
          ),
        }))
        .filter((row) => Number.isFinite(row.balance) && row.balance > 0)
        .sort((a, b) => (a.expiresOn ?? "9999-12-31").localeCompare(b.expiresOn ?? "9999-12-31"));
      const lines = (() => {
        if (batchId) {
          return [
            {
              warehouseId,
              productVariantId: variantId,
              batchId,
              quantity,
              uomId,
              ...(sourceRows.length ? { sources: sourceRows } : {}),
            },
          ];
        }
        // No manual lot selected: auto-split quantity by available lots (FEFO style).
        const out: {
          warehouseId: string;
          productVariantId: string;
          batchId: string;
          quantity: string;
          uomId: string;
        }[] = [];
        let remaining = qty;
        for (const row of variantBatches) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, row.balance);
          if (take <= 0) continue;
          out.push({
            warehouseId,
            productVariantId: variantId,
            batchId: row.id,
            quantity: take.toFixed(3),
            uomId,
          });
          remaining = Math.round((remaining - take) * 1000) / 1000;
        }
        if (remaining > 0 || !out.length) {
          throw new Error(t("trading.lotAutoInsufficient"));
        }
        return out;
      })();
      const input = { purpose: "partner_transfer" as const, lines };
      const response = await adminApi("/api/v1/issues", {
        method: "POST",
        body: JSON.stringify(input),
      });
      if (!response.ok) throw await responseError(response);
      const doc = (await response.json()).data as Document;
      setSelected(doc);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "submit" | "confirm" | "cancel") {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const response = await adminApi(`/api/v1/issues/${selected.id}/${action}`, {
        method: "POST",
        headers: {
          "if-match": String(selected.version),
          ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}),
        },
        body: "{}",
      });
      if (!response.ok) throw await responseError(response);
      const detail = await adminApi(`/api/v1/issues/${selected.id}`);
      if (!detail.ok) throw await responseError(detail);
      setSelected((await detail.json()).data as Document);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function createAndConfirmNotice() {
    if (!selected || !destinationPartnerId) return;
    setBusy(true);
    setError("");
    setNoticeMessage("");
    try {
      const create = await adminApi("/api/v1/transfers", {
        method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({
          linkedIssueId: selected.id,
          destinationPartnerId,
          note: transferNote.trim() || undefined,
        }),
      });
      if (!create.ok) throw await responseError(create);
      const transfer = (await create.json()).data as { id: string; version: number; status: string };
      if (transfer.status === "draft") {
        const confirm = await adminApi(`/api/v1/transfers/${transfer.id}/confirm`, {
          method: "POST",
          headers: {
            "if-match": String(transfer.version),
            "idempotency-key": crypto.randomUUID(),
          },
          body: "{}",
        });
        if (!confirm.ok) throw await responseError(confirm);
      }
      setNoticeMessage(`Notice sent (${transfer.id.slice(0, 8)})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function select(id: string) {
    try {
      const response = await adminApi(`/api/v1/issues/${id}`);
      if (!response.ok) throw await responseError(response);
      setSelected((await response.json()).data as Document);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    }
  }

  const stockKeepingUom = uoms.find((unit) => unit.isStockKeeping)?.uomId ?? uomId;

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">{t("trading.partnerOutboundTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("trading.partnerOutboundHint")}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t("trading.partnerOutboundStepCreate")}</li>
          <li>{t("trading.partnerOutboundStepApprove")}</li>
          <li>{t("trading.partnerOutboundStepConfirm")}</li>
          <li>{t("trading.partnerOutboundStepNotify")}</li>
        </ol>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="button" variant="outline" asChild>
            <Link href="/trading/approvals">{t("trading.partnerOutboundApprovals")}</Link>
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/pos">{t("nav.pos")}</Link>
          </Button>
        </div>
      </header>

      <form onSubmit={createDraft} className="grid gap-3 rounded border p-4 sm:grid-cols-2">
        <h2 className="sm:col-span-2 font-semibold">{t("trading.partnerOutboundCreateIssue")}</h2>
        <label className="text-sm">
          Product / variant
          <select
            className="mt-1 w-full border p-2"
            value={variantId}
            required
            onChange={(event) => {
              setVariantId(event.target.value);
              setBatchId("");
              setIssueSources([]);
              setSourceRows([]);
              setNextSourceCursor(null);
            }}
          >
            <option value="">—</option>
            {variants.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Warehouse
          <select
            className="mt-1 w-full border p-2"
            value={warehouseId}
            required
            onChange={(event) => {
              setWarehouseId(event.target.value);
              setIssueSources([]);
              setSourceRows([]);
              setNextSourceCursor(null);
            }}
          >
            <option value="">—</option>
            {warehouses.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
          {warehouses.length === 0 && (
            <p className="mt-1 text-sm text-destructive" role="status">
              No warehouse in scope. Admin must assign membership warehouse, then re-login.
            </p>
          )}
        </label>
        <label className="text-sm">
          Quantity
          <input
            className="mt-1 w-full border p-2"
            required
            type="text"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          UoM
          <select
            className="mt-1 w-full border p-2"
            value={uomId}
            required
            onChange={(event) => setUomId(event.target.value)}
          >
            {uoms.map((row) => (
              <option key={row.uomId} value={row.uomId}>
                {row.isStockKeeping ? "Stock UoM" : "Pack UoM"} · {row.factorToStockUom}
              </option>
            ))}
          </select>
        </label>
        <p className="sm:col-span-2 text-sm text-muted-foreground">
          {t("trading.purposePartnerTransfer")} — purpose locked for this wizard.
        </p>
        <p className="sm:col-span-2 text-xs text-muted-foreground">{t("trading.lotAutoHint")}</p>
        <label className="sm:col-span-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={manualLot}
            onChange={(event) => {
              const on = event.target.checked;
              setManualLot(on);
              if (!on) {
                setBatchId("");
                setIssueSources([]);
                setSourceRows([]);
                setNextSourceCursor(null);
              }
            }}
          />
          {t("trading.lotManualToggle")}
        </label>
        {manualLot ? (
          <>
            <label className="text-sm sm:col-span-2">
              {t("trading.lotManualLabel")}
              <select
                className="mt-1 w-full border p-2"
                value={batchId}
                required
                onChange={(event) => {
                  setBatchId(event.target.value);
                  setIssueSources([]);
                  setSourceRows([]);
                  setNextSourceCursor(null);
                }}
              >
                <option value="">—</option>
                {batches
                  .filter((row) => row.productVariantId === variantId)
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.localCode}
                    </option>
                  ))}
              </select>
            </label>
            <section className="space-y-2 rounded border p-3 sm:col-span-2">
              <h3 className="font-semibold">{t("trading.issueSourcesTitle")}</h3>
              {sourceRows.map((row, index) => (
                <div key={index} className="flex flex-wrap gap-2">
                  <select
                    className="min-w-56 flex-1 border p-2"
                    required
                    value={row.sourceLineId}
                    onChange={(event) =>
                      setSourceRows((previous) =>
                        previous.map((item, i) =>
                          i === index ? { ...item, sourceLineId: event.target.value } : item,
                        ),
                      )
                    }
                  >
                    <option value="">—</option>
                    {issueSources
                      .filter((source) => source.uomId === stockKeepingUom)
                      .map((source) => (
                        <option key={source.sourceLineId} value={source.sourceLineId}>
                          {source.documentNumber} · {source.availableQuantity}
                        </option>
                      ))}
                  </select>
                  <input
                    className="w-36 border p-2"
                    type="text"
                    inputMode="decimal"
                    required
                    value={row.quantity}
                    onChange={(event) =>
                      setSourceRows((previous) =>
                        previous.map((item, i) =>
                          i === index ? { ...item, quantity: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSourceRows((previous) => previous.filter((_, i) => i !== index))}
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!batchId || !warehouseId}
                  onClick={() =>
                    setSourceRows((previous) => [...previous, { sourceLineId: "", quantity: "" }])
                  }
                >
                  Add source
                </Button>
                {nextSourceCursor && (
                  <Button type="button" variant="outline" onClick={() => void moreSources()}>
                    Load more
                  </Button>
                )}
              </div>
            </section>
          </>
        ) : null}
        <Button className="sm:col-span-2" disabled={busy} type="submit">
          {t("trading.partnerOutboundCreateIssue")}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {noticeMessage && <p className="text-sm text-muted-foreground">{noticeMessage}</p>}

      {selected && (
        <section className="space-y-3 rounded border p-4">
          <p>
            <strong>{selected.documentNumber}</strong> · {selected.status} · approval:{" "}
            {selected.approval?.state ?? "n/a"}
          </p>
          <div className="flex flex-wrap gap-2">
            {selected.status === "draft" && (
              <Button disabled={busy} onClick={() => void act("submit")}>
                Submit for approval
              </Button>
            )}
            {selected.status === "approved" && (
              <Button
                disabled={busy || selected.approval?.state !== "approved"}
                onClick={() => void act("confirm")}
              >
                Confirm stock out
              </Button>
            )}
            {["draft", "pending_approval", "approved"].includes(selected.status) && (
              <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>
                Cancel
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href={`/trading/issues/${selected.id}`}>{t("trading.partnerOutboundOpenIssue")}</Link>
            </Button>
          </div>
          {selected.status === "confirmed" && transferEligible && (
            <div className="rounded border border-primary/40 bg-muted/30 p-3 space-y-2">
              <p className="text-sm">{t("trading.partnerOutboundStepNotify")}</p>
              <label className="block text-sm">
                Partner
                <select
                  className="mt-1 w-full border p-2"
                  value={destinationPartnerId}
                  onChange={(event) => setDestinationPartnerId(event.target.value)}
                >
                  <option value="">—</option>
                  {transferPartners.map((partner) => (
                    <option key={partner.id} value={partner.id}>
                      {partner.displayName} ({partner.issuerInstanceId})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Note
                <input
                  className="mt-1 w-full border p-2"
                  value={transferNote}
                  onChange={(event) => setTransferNote(event.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy || !destinationPartnerId} onClick={() => void createAndConfirmNotice()}>
                  {t("trading.partnerOutboundNotify")}
                </Button>
                <Button variant="outline" asChild>
                  <Link href={`/trading/transfers/create?issueId=${encodeURIComponent(selected.id)}`}>
                    Legacy transfer screen
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("trading.partnerOutboundListHint")}</h2>
        <ul className="space-y-2">
          {partnerDocs.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center gap-3">
              <button type="button" className="underline" onClick={() => void select(doc.id)}>
                {doc.documentNumber} · {doc.status} ·{" "}
                {new Date(doc.createdAt).toLocaleDateString()}
              </button>
              <Link className="text-sm underline" href={`/trading/issues/${doc.id}`}>
                {t("trading.partnerOutboundOpenIssue")}
              </Link>
            </li>
          ))}
          {partnerDocs.length === 0 && (
            <li className="text-sm text-muted-foreground">{t("trading.emptyHistory")}</li>
          )}
        </ul>
        {manualLot && batchId ? (
          <p className="text-xs text-muted-foreground">
            On-hand:{" "}
            {balances.find((row) => row.batchId === batchId && row.warehouseId === warehouseId)
              ?.quantity ?? "—"}
          </p>
        ) : null}
      </section>
    </main>
  );
}
