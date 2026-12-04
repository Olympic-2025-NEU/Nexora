// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { NativeSelect } from "@/app/components/ui/native-select";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import {
  displayNote,
  embedDestinationPartner,
  parseDestinationPartner,
} from "../_lib/destination-partner-note";

type Document = {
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
type Batch = { id: string; productVariantId: string; localCode: string; qualityStatus: string; expiresOn?: string };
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
type Transfer = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
  note?: string | null;
  destinationPartnerId: string;
  destinationPartnerName?: string | null;
};

function mapDomainError(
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

async function responseError(response: Response, t: (key: string) => string) {
  const body = (await response.json()) as {
    error?: string;
    details?: { requested: string; available: string };
  };
  return mapDomainError(t, body, response.status);
}

function statusLabel(t: (key: string) => string, status: string): string {
  if (status === "draft") return t("trading.statusDraft");
  if (status === "pending_approval") return t("trading.statusPendingApproval");
  if (status === "approved") return t("trading.statusApproved");
  if (status === "confirmed") return t("trading.statusConfirmed");
  if (status === "cancelled") return t("trading.statusCancelled");
  return status;
}

function parseQty(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  return Math.round(n * 1000) / 1000;
}

/** Greedy FEFO-friendly source lines for one issue line (stock UoM). */
async function allocateIssueSources(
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

export function PartnerOutboundClient() {
  const t = useT();
  const searchParams = useSearchParams();
  const presetIssueId = searchParams.get("issueId")?.trim() || "";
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
  const [existingTransfer, setExistingTransfer] = useState<Transfer | null>(null);
  const [transferPartners, setTransferPartners] = useState<TransferOptions["partners"]>([]);
  const [createPartnerId, setCreatePartnerId] = useState("");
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
    let cancelled = false;
    void adminApi("/api/v1/transfers?options=1")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { data: TransferOptions };
        if (cancelled) return;
        setTransferPartners(body.data.partners ?? []);
        setCreatePartnerId((current) => current || body.data.partners?.[0]?.id || "");
      })
      .catch(() => {
        /* partners stay empty — form shows guidance */
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
        if (!response.ok) throw await responseError(response, t);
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
  }, [batchId, warehouseId, t]);

  useEffect(() => {
    const ready = selected?.status === "confirmed" && selected.purpose === "partner_transfer";
    if (!ready || !selected) {
      startTransition(() => { setTransferEligible(false); setExistingTransfer(null); });
      return;
    }
    let cancelled = false;
    void Promise.all([
      adminApi("/api/v1/transfers?options=1"),
      adminApi(`/api/v1/transfers?linkedIssueId=${encodeURIComponent(selected.id)}`),
    ])
      .then(async ([optionsResponse, existingResponse]) => {
        if (!optionsResponse.ok) throw await responseError(optionsResponse, t);
        if (!existingResponse.ok) throw await responseError(existingResponse, t);
        const options = (await optionsResponse.json()) as { data: TransferOptions };
        const existing = (await existingResponse.json()) as { data: Transfer[] };
        const existingTransfer = existing.data[0] ?? null;
        if (!cancelled) {
          setExistingTransfer(existingTransfer);
          setTransferEligible(options.data.issues.some((row) => row.id === selected.id) ||
            existingTransfer?.status === "draft");
          setTransferPartners(options.data.partners ?? []);
          const fromNote = parseDestinationPartner(selected.note);
          setDestinationPartnerId(existingTransfer?.destinationPartnerId ||
            (fromNote && options.data.partners.some((p) => p.id === fromNote) ? fromNote : "") ||
            options.data.partners?.[0]?.id || "");
          setTransferNote(displayNote(existingTransfer?.note ?? selected.note));
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setTransferEligible(false);
          setError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selected, t]);

  async function moreSources() {
    if (!nextSourceCursor) return;
    try {
      const response = await adminApi(
        `/api/v1/lots/${batchId}/issue-sources?warehouseId=${warehouseId}&cursor=${nextSourceCursor}`,
      );
      if (!response.ok) throw await responseError(response, t);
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
      if (!createPartnerId) throw new Error(t("trading.partnerOutboundRecipientRequired"));
      if (!transferPartners.some((partner) => partner.id === createPartnerId)) {
        throw new Error(t("trading.partnerOutboundNoPartners"));
      }
      const qty = parseQty(quantity);
      if (!Number.isFinite(qty)) throw new Error(t("trading.lotAutoInsufficient"));
      const stockedBatches = batches
        .filter((row) => row.productVariantId === variantId)
        .map((row) => ({
          ...row,
          balance: parseQty(
            balances.find((b) => b.batchId === row.id && b.warehouseId === warehouseId)?.quantity ?? "0",
          ),
        }))
        .filter((row) => Number.isFinite(row.balance) && row.balance > 0);
      if (batchId && batches.find((row) => row.id === batchId)?.qualityStatus !== "available") {
        throw new Error(t("trading.partnerOutboundQualityBlocked"));
      }
      const variantBatches = stockedBatches
        .filter((row) => row.qualityStatus === "available")
        .sort((a, b) => (a.expiresOn ?? "9999-12-31").localeCompare(b.expiresOn ?? "9999-12-31"));
      if (!batchId && !variantBatches.length && stockedBatches.length) {
        throw new Error(t("trading.partnerOutboundQualityBlocked"));
      }
      const stockUomId = uoms.find((unit) => unit.isStockKeeping)?.uomId ?? uomId;
      type IssueLine = {
        warehouseId: string;
        productVariantId: string;
        batchId: string;
        quantity: string;
        uomId: string;
        sources: { sourceLineId: string; quantity: string }[];
      };
      let lines: IssueLine[];
      if (batchId) {
        const sources =
          sourceRows.length > 0
            ? sourceRows
            : await allocateIssueSources(
                {
                  batchId,
                  warehouseId,
                  quantity,
                  stockUomId,
                },
                t,
              );
        lines = [
          {
            warehouseId,
            productVariantId: variantId,
            batchId,
            quantity,
            uomId,
            sources,
          },
        ];
      } else {
        // No manual lot: auto-split by available lots (FEFO) and declare receipt sources.
        const out: IssueLine[] = [];
        let remaining = qty;
        for (const row of variantBatches) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, row.balance);
          if (take <= 0) continue;
          const quantityStr = take.toFixed(3);
          const sources = await allocateIssueSources(
            {
              batchId: row.id,
              warehouseId,
              quantity: quantityStr,
              stockUomId,
            },
            t,
          );
          out.push({
            warehouseId,
            productVariantId: variantId,
            batchId: row.id,
            quantity: quantityStr,
            uomId,
            sources,
          });
          remaining = Math.round((remaining - take) * 1000) / 1000;
        }
        if (remaining > 0 || !out.length) {
          throw new Error(t("trading.lotAutoInsufficient"));
        }
        lines = out;
      }
      const input = {
        purpose: "partner_transfer" as const,
        note: embedDestinationPartner(undefined, createPartnerId),
        lines,
      };
      const response = await adminApi("/api/v1/issues", {
        method: "POST",
        body: JSON.stringify(input),
      });
      if (!response.ok) throw await responseError(response, t);
      const doc = (await response.json()).data as Document;
      setSelected(doc);
      setDestinationPartnerId(createPartnerId);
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
      if (!response.ok) throw await responseError(response, t);
      const detail = await adminApi(`/api/v1/issues/${selected.id}`);
      if (!detail.ok) throw await responseError(detail, t);
      setSelected((await detail.json()).data as Document);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function createAndConfirmNotice() {
    if (!selected || (!existingTransfer && !destinationPartnerId)) return;
    setBusy(true);
    setError("");
    setNoticeMessage("");
    try {
      let transfer = existingTransfer;
      if (!transfer) {
        const create = await adminApi("/api/v1/transfers", {
          method: "POST",
          headers: { "idempotency-key": crypto.randomUUID() },
          body: JSON.stringify({
            linkedIssueId: selected.id,
            destinationPartnerId,
            note: transferNote.trim() || undefined,
          }),
        });
        if (create.ok) {
          transfer = (await create.json()).data as Transfer;
        } else {
          const body = (await create.json()) as { error?: string };
          if (body.error !== "TRANSFER_ALREADY_EXISTS") throw mapDomainError(t, body, create.status);
          const lookup = await adminApi(`/api/v1/transfers?linkedIssueId=${encodeURIComponent(selected.id)}`);
          if (!lookup.ok) throw await responseError(lookup, t);
          transfer = ((await lookup.json()) as { data: Transfer[] }).data[0] ?? null;
          if (!transfer) throw new Error(t("admin.loadFailed"));
        }
        setExistingTransfer(transfer);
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
        setExistingTransfer({ ...transfer, status: confirmed.status, version: confirmed.version });
      }
      setTransferEligible(false);
      setNoticeMessage(t("trading.partnerOutboundNoticeSent"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function select(id: string) {
    try {
      const response = await adminApi(`/api/v1/issues/${id}`);
      if (!response.ok) throw await responseError(response, t);
      setSelected((await response.json()).data as Document);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.loadFailed"));
    }
  }

  useEffect(() => {
    if (!presetIssueId) return;
    let cancelled = false;
    void adminApi(`/api/v1/issues/${presetIssueId}`)
      .then(async (response) => {
        if (!response.ok) throw await responseError(response, t);
        if (!cancelled) setSelected((await response.json()).data as Document);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [presetIssueId, t]);

  const stockKeepingUom = uoms.find((unit) => unit.isStockKeeping)?.uomId ?? uomId;

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={t("trading.partnerOutboundTitle")}
        description={t("trading.partnerOutboundHint")}
        actions={<>
          <Button type="button" variant="outline" asChild>
            <Link href="/trading/approvals">{t("trading.partnerOutboundApprovals")}</Link>
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/pos">{t("nav.pos")}</Link>
          </Button>
        </>}
      />
      <div className="rounded-lg border border-border bg-card p-4">
        <ol className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
          <li>{t("trading.partnerOutboundStepCreate")}</li>
          <li>{t("trading.partnerOutboundStepApprove")}</li>
          <li>{t("trading.partnerOutboundStepConfirm")}</li>
          <li>{t("trading.partnerOutboundStepNotify")}</li>
        </ol>
      </div>

      <form onSubmit={createDraft} className="grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
        <h2 className="sm:col-span-2 font-semibold">{t("trading.partnerOutboundCreateIssue")}</h2>
        <label className="text-sm sm:col-span-2">
          {t("trading.partnerOutboundRecipient")}
          <NativeSelect
            className="mt-1"
            required
            value={createPartnerId}
            onChange={(event) => setCreatePartnerId(event.target.value)}
          >
            <option value="">—</option>
            {transferPartners.map((partner) => (
              <option key={partner.id} value={partner.id}>
                {partner.displayName}
              </option>
            ))}
          </NativeSelect>
          <span className="mt-1 block text-xs text-muted-foreground">
            {transferPartners.length
              ? t("trading.partnerOutboundRecipientHint")
              : t("trading.partnerOutboundNoPartners")}
          </span>
        </label>
        <label className="text-sm">
          {t("trading.issueVariant")}
          <NativeSelect
            className="mt-1"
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
          </NativeSelect>
        </label>
        <label className="text-sm">
          {t("inbound.colWarehouse")}
          <NativeSelect
            className="mt-1"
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
          </NativeSelect>
          {warehouses.length === 0 && (
            <p className="mt-1 text-sm text-destructive" role="status">
              {t("trading.issueNoWarehouse")}
            </p>
          )}
        </label>
        <label className="text-sm">
          {t("inbound.colQty")}
          <Input
            className="mt-1"
            required
            type="text"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          {t("inbound.colUom")}
          <NativeSelect
            className="mt-1"
            value={uomId}
            required
            onChange={(event) => setUomId(event.target.value)}
          >
            {uoms.map((row) => (
              <option key={row.uomId} value={row.uomId}>
                {row.isStockKeeping ? t("trading.issueStockUom") : t("trading.issuePackUom")} · {row.factorToStockUom}
              </option>
            ))}
          </NativeSelect>
        </label>
        <p className="sm:col-span-2 text-sm text-muted-foreground">
          {t("trading.purposePartnerTransfer")}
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
              <NativeSelect
                className="mt-1"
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
              </NativeSelect>
            </label>
            <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-4 sm:col-span-2">
              <h3 className="font-semibold">{t("trading.issueSourcesTitle")}</h3>
              {sourceRows.map((row, index) => (
                <div key={index} className="flex flex-wrap gap-2">
                  <NativeSelect
                    className="min-w-56 flex-1"
                    aria-label={`${t("trading.issueSourcesTitle")} ${index + 1}`}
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
                  </NativeSelect>
                  <Input
                    className="w-36"
                    aria-label={`${t("inbound.colQty")} ${index + 1}`}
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
                    {t("trading.issueRemoveSource")}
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
                  {t("trading.issueAddSource")}
                </Button>
                {nextSourceCursor && (
                  <Button type="button" variant="outline" onClick={() => void moreSources()}>
                    {t("trading.issueLoadMoreSources")}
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

      {error && <p role="alert" className="text-sm text-destructive">
        {error}{error === t("trading.partnerOutboundQualityBlocked") ? <>{" "}
          <Link className="underline" href="/batches">{t("trading.partnerOutboundReviewLots")}</Link>
        </> : null}
      </p>}
      {noticeMessage && <p className="text-sm text-muted-foreground">{noticeMessage}</p>}

      {selected && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-5">
          <p>
            <strong>{selected.documentNumber}</strong> · {statusLabel(t, selected.status)}
          </p>
          {(() => {
            const partnerId =
              parseDestinationPartner(selected.note) || destinationPartnerId || createPartnerId;
            const partner = transferPartners.find((row) => row.id === partnerId);
            return partner ? (
              <p className="text-sm text-muted-foreground">
                {t("trading.partnerOutboundRecipient")}: <strong>{partner.displayName}</strong>
              </p>
            ) : null;
          })()}
          {selected.status === "draft" ? (
            <p className="text-sm text-muted-foreground" role="status">
              {t("trading.partnerOutboundNextDraft")}
            </p>
          ) : null}
          {selected.status === "pending_approval" ? (
            <div className="space-y-1 text-sm text-muted-foreground" role="status">
              <p>{t("trading.partnerOutboundNextPending")}</p>
              <p>{t("trading.partnerOutboundApproveElsewhere")}</p>
              {selected.lines.some((line) => !line.sources?.length) ? (
                <p className="text-amber-700 dark:text-amber-400">
                  {t("trading.partnerOutboundMissingSources")}
                </p>
              ) : null}
            </div>
          ) : null}
          {selected.status === "approved" ? (
            <p className="text-sm text-muted-foreground" role="status">
              {t("trading.partnerOutboundNextApproved")}
            </p>
          ) : null}
          {selected.status === "confirmed" && !transferEligible && !existingTransfer ? (
            <p className="text-sm text-muted-foreground" role="status">
              {t("trading.partnerOutboundNextNotifyGate")}
            </p>
          ) : null}
          {selected.status === "confirmed" && existingTransfer?.status === "confirmed" ? (
            <p className="rounded-lg border border-emerald-600/30 bg-emerald-600/10 p-4 text-sm" role="status">
              {t("trading.partnerOutboundAlreadySent")}{" "}
              <Link className="font-semibold underline" href={`/trading/transfers/${existingTransfer.id}`}>
                {existingTransfer.documentNumber}
              </Link>
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {selected.status === "draft" && (
              <Button disabled={busy} onClick={() => void act("submit")}>
                {t("trading.partnerOutboundSubmit")}
              </Button>
            )}
            {selected.status === "pending_approval" && (
              <Button variant="outline" asChild>
                <Link href="/trading/approvals">{t("trading.partnerOutboundApprovals")}</Link>
              </Button>
            )}
            {selected.status === "approved" && (
              <Button
                disabled={busy || selected.approval?.state !== "approved"}
                onClick={() => void act("confirm")}
              >
                {t("trading.partnerOutboundConfirmIssue")}
              </Button>
            )}
            {["draft", "pending_approval", "approved"].includes(selected.status) && (
              <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>
                {t("trading.partnerOutboundCancel")}
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href={`/trading/issues/${selected.id}`}>{t("trading.partnerOutboundOpenIssue")}</Link>
            </Button>
          </div>
          {selected.status === "confirmed" && transferEligible && existingTransfer?.status !== "confirmed" && (
            <div className="space-y-2 rounded-lg border border-primary/40 bg-muted/30 p-4">
              <p className="text-sm font-medium">{t("trading.partnerOutboundStepNotify")}</p>
              {existingTransfer?.status === "draft" ? (
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  {t("trading.partnerOutboundPendingNotice")}{" "}
                  <Link className="font-semibold underline" href={`/trading/transfers/${existingTransfer.id}`}>
                    {existingTransfer.documentNumber}
                  </Link>
                  {" · "}{t("trading.partnerOutboundRecipient")}: {existingTransfer.destinationPartnerName ?? "—"}
                </p>
              ) : (
                <>
                  <label className="block text-sm">
                    {t("trading.partnerOutboundRecipient")}
                    <NativeSelect
                      className="mt-1"
                      value={destinationPartnerId}
                      onChange={(event) => setDestinationPartnerId(event.target.value)}
                    >
                      <option value="">—</option>
                      {transferPartners.map((partner) => (
                        <option key={partner.id} value={partner.id}>
                          {partner.displayName}
                        </option>
                      ))}
                    </NativeSelect>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {t("trading.partnerOutboundRecipientHint")}
                    </span>
                  </label>
                  <label className="block text-sm">
                    {t("inbound.note")}
                    <Input
                      className="mt-1"
                      value={transferNote}
                      onChange={(event) => setTransferNote(event.target.value)}
                    />
                  </label>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy || (!existingTransfer && !destinationPartnerId)} onClick={() => void createAndConfirmNotice()}>
                  {t(existingTransfer ? "trading.partnerOutboundRetryNotice" : "trading.partnerOutboundNotify")}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">{t("trading.partnerOutboundListHint")}</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {partnerDocs.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/20">
              <button type="button" className="font-medium text-orange-700 hover:underline dark:text-orange-400" onClick={() => void select(doc.id)}>
                {doc.documentNumber} · {statusLabel(t, doc.status)} ·{" "}
                {new Date(doc.createdAt).toLocaleDateString()}
              </button>
              <Link className="text-sm text-muted-foreground underline-offset-2 hover:underline" href={`/trading/issues/${doc.id}`}>
                {t("trading.partnerOutboundOpenIssue")}
              </Link>
            </li>
          ))}
          {partnerDocs.length === 0 && (
            <li className="px-4 py-8 text-sm text-muted-foreground">{t("trading.emptyHistory")}</li>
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
    </section>
  );
}
