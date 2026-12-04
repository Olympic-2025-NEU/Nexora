// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";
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
import { SupplierFormModal } from "@/app/(erp)/trading/suppliers/_components/supplier-form-modal";
import type { LocalSupplierRow } from "@/app/(erp)/trading/suppliers/_components/types";

type SourceKind = "local" | "nexora";

type LocalLine = {
  key: string;
  productVariantId: string;
  batchId: string;
  warehouseId: string;
  uomId: string;
  quantity: string;
  supplierLotCode?: string;
  productLabel?: string;
};

type NexoraLot = {
  sourceLineId: string;
  quantity: string;
  unit: "EA" | "KG" | "L";
  product: { productId: string };
  productSnapshot?: { name: string; sku?: string | null };
  display?: {
    name: string | null;
    sku: string | null;
    localProductId: string | null;
    localBatchId: string | null;
  };
  senderBatch: { batchId: string };
};

type NexoraMessage = {
  messageId: string;
  issuerInstanceId: string;
  sourceDocument: { id: string };
  lots: NexoraLot[];
  receivingStatus?: string;
  partnerDisplayName?: string | null;
  partnerCode?: string | null;
};

type NexoraEntry = {
  sourceLineId: string;
  actualQuantity: string;
  warehouseId: string;
  unit: NexoraLot["unit"];
};

type BatchOption = { id: string; localCode: string; productVariantId: string;
  sourceLocalSupplierId: string | null; supplierLotCode: string | null };
type VariantOption = { id: string; label: string; productId: string };
type UomOption = { uomId: string; isStockKeeping: boolean; code?: string };

type ReceiptDoc = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
  note: string | null;
  localSupplierId: string | null;
  localSupplier: { id: string; code: string; displayName: string } | null;
  approval?: { state: string } | null;
  lines: {
    id: string;
    warehouseId: string;
    productVariantId: string;
    batchId: string;
    uomId: string;
    quantity: string | null;
  }[];
};

type ReceivingDoc = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
  inboundMessageId: string;
  sourceIssuerInstanceId: string;
  sourceTransferId: string;
  sentQuantity: string;
  actualQuantity: string | null;
  discrepancyQuantity: string | null;
  discrepancyReason: string | null;
  lines: {
    id: string;
    sourceLineId: string;
    batchId: string;
    warehouseId: string;
    productId: string;
    productName?: string | null;
    productSku?: string | null;
    sentQuantity: string;
    actualQuantity: string;
  }[];
};

let lineKeySeq = 0;
function newLineKey() {
  // Avoid crypto.randomUUID during SSR/prerender (Next 16 cacheComponents).
  lineKeySeq += 1;
  return `line-${lineKeySeq}`;
}

export function InboundFormClient({
  id: idProp,
  initialKind,
  initialMessageId,
}: {
  id?: string;
  initialKind?: SourceKind;
  initialMessageId?: string;
}) {
  const t = useT();
  const router = useRouter();
  const routeParams = useParams<{ id?: string }>();
  const searchParams = useSearchParams();

  const id = idProp ?? (typeof routeParams?.id === "string" ? routeParams.id : undefined);
  const kindParam = searchParams.get("kind");
  const resolvedKind: SourceKind | undefined =
    initialKind ??
    (kindParam === "nexora" || kindParam === "local" ? kindParam : undefined);
  const resolvedMessageId =
    initialMessageId ?? searchParams.get("messageId") ?? undefined;

  const creating = !id;

  const [sourceKind, setSourceKind] = useState<SourceKind>(resolvedKind ?? "local");
  const [kindLocked, setKindLocked] = useState(Boolean(id) || Boolean(resolvedMessageId));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [messagePrefillDone, setMessagePrefillDone] = useState(false);

  // Shared catalogs
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [suppliers, setSuppliers] = useState<LocalSupplierRow[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);

  // Local lines
  const [localLines, setLocalLines] = useState<LocalLine[]>([
    { key: newLineKey(), productVariantId: "", batchId: "", warehouseId: "", uomId: "", quantity: "" },
  ]);
  // An inbound line always gets a new internal stock lot. Its supplier code is metadata.
  const manualLot = false;
  const [uomsByVariant, setUomsByVariant] = useState<Record<string, UomOption[]>>({});
  const [receipt, setReceipt] = useState<ReceiptDoc | null>(null);

  // Nexora
  const [messages, setMessages] = useState<NexoraMessage[]>([]);
  const [messageId, setMessageId] = useState(resolvedMessageId ?? "");
  const [nexoraEntries, setNexoraEntries] = useState<NexoraEntry[]>([]);
  const [reason, setReason] = useState("");
  const [receiving, setReceiving] = useState<ReceivingDoc | null>(null);

  const message = useMemo(
    () => messages.find((m) => m.messageId === messageId) ?? null,
    [messages, messageId],
  );

  const loadCatalogs = useCallback(async () => {
    const [wh, products, lots, supplierRes] = await Promise.all([
      adminApi("/api/v1/warehouses?limit=100"),
      adminApi("/api/v1/products?limit=50"),
      adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/local-suppliers?status=active"),
    ]);
    if (wh.ok) setWarehouses(((await wh.json()).data ?? []) as { id: string; name: string }[]);
    if (lots.ok) {
      setBatches(
        (((await lots.json()).data ?? []) as BatchOption[]).map((b) => ({
          id: b.id,
          localCode: b.localCode,
          productVariantId: b.productVariantId,
          sourceLocalSupplierId: b.sourceLocalSupplierId,
          supplierLotCode: b.supplierLotCode,
        })),
      );
    }
    if (supplierRes.ok) {
      setSuppliers(((await supplierRes.json()).data as LocalSupplierRow[]) ?? []);
    }
    if (products.ok) {
      const productsData = ((await products.json()).data ?? []) as { id: string; name: string }[];
      const pages = await Promise.all(
        productsData.map(async (product) => {
          const response = await adminApi(`/api/v1/products/${product.id}/variants`);
          if (!response.ok) return [];
          return ((await response.json()).data as { id: string; sku: string | null }[]).map(
            (variant) => ({
              id: variant.id,
              productId: product.id,
              label: `${product.name} · ${variant.sku ?? variant.id.slice(0, 8)}`,
            }),
          );
        }),
      );
      setVariants(pages.flat());
    }
  }, []);

  const loadNexoraOptions = useCallback(async () => {
    const res = await adminApi("/api/v1/receivings?options=1");
    if (!res.ok) {
      // Local path must still work when federation options are unavailable.
      console.warn("inbound nexora options failed", res.status);
      setMessages([]);
      return;
    }
    const data = (await res.json()).data as {
      messages: NexoraMessage[];
      warehouses: { id: string; name: string }[];
    };
    setMessages(data.messages ?? []);
    if (data.warehouses?.length) setWarehouses(data.warehouses);
  }, []);

  const loadExisting = useCallback(async () => {
    if (!id) return;
    setKindLocked(true);
    const preferNexora = resolvedKind === "nexora";
    const order: SourceKind[] = preferNexora ? ["nexora", "local"] : ["local", "nexora"];
    let loaded = false;
    for (const kind of order) {
      if (kind === "local") {
        const res = await adminApi(`/api/v1/receipts/${id}`);
        if (!res.ok) continue;
        const doc = (await res.json()).data as ReceiptDoc;
        setSourceKind("local");
        setReceipt(doc);
        setNote(doc.note ?? "");
        setSupplierId(doc.localSupplierId ?? "");
        setLocalLines(
          doc.lines.length
            ? doc.lines.map((line) => ({
                key: line.id,
                productVariantId: line.productVariantId,
                batchId: line.batchId,
                warehouseId: line.warehouseId,
                uomId: line.uomId,
                quantity: line.quantity ?? "",
              }))
            : [
                {
                  key: newLineKey(),
                  productVariantId: "",
                  batchId: "",
                  warehouseId: "",
                  uomId: "",
                  quantity: "",
                },
              ],
        );
        loaded = true;
        break;
      }
      const res = await adminApi(`/api/v1/receivings/${id}`);
      if (!res.ok) continue;
      const doc = (await res.json()).data as ReceivingDoc;
      setSourceKind("nexora");
      setReceiving(doc);
      setMessageId(doc.inboundMessageId);
      setReason(doc.discrepancyReason ?? "");
      setNexoraEntries(
        doc.lines.map((line) => ({
          sourceLineId: line.sourceLineId,
          actualQuantity: line.actualQuantity,
          warehouseId: line.warehouseId,
          unit: "EA",
        })),
      );
      loaded = true;
      break;
    }
    if (!loaded) throw new Error(t("inbound.loadFailed"));
  }, [id, resolvedKind, t]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      void (async () => {
        try {
          setError(null);
          await loadCatalogs();
          await loadNexoraOptions();
          if (id) await loadExisting();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : t("inbound.loadFailed"));
        }
      })();
    });
    return () => {
      cancelled = true;
    };
  }, [id, loadCatalogs, loadExisting, loadNexoraOptions, t]);

  async function ensureUoms(variantId: string) {
    if (!variantId || uomsByVariant[variantId]) return;
    const res = await adminApi(`/api/v1/variants/${variantId}/uoms`);
    if (!res.ok) return;
    const rows = ((await res.json()).data ?? []) as UomOption[];
    setUomsByVariant((prev) => ({ ...prev, [variantId]: rows }));
  }

  function updateLocalLine(key: string, patch: Partial<LocalLine>) {
    setLocalLines((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function selectMessage(value: string) {
    setMessageId(value);
    setReason("");
    const msg = messages.find((row) => row.messageId === value);
    setNexoraEntries(
      (msg?.lots ?? []).map((lot) => ({
        sourceLineId: lot.sourceLineId,
        actualQuantity: lot.quantity,
        warehouseId: warehouses[0]?.id ?? "",
        unit: lot.unit,
      })),
    );
  }

  useEffect(() => {
    if (id || messagePrefillDone || !resolvedMessageId || messages.length === 0) return;
    const msg = messages.find((row) => row.messageId === resolvedMessageId);
    if (!msg) return;
    startTransition(() => {
      setSourceKind("nexora");
      setKindLocked(true);
      setMessageId(resolvedMessageId);
      setReason("");
      setNexoraEntries(
        msg.lots.map((lot) => ({
          sourceLineId: lot.sourceLineId,
          actualQuantity: lot.quantity,
          warehouseId: warehouses[0]?.id ?? "",
          unit: lot.unit,
        })),
      );
      setMessagePrefillDone(true);
    });
  }, [id, resolvedMessageId, messagePrefillDone, messages, warehouses]);

  // Sync kind from URL when creating (client navigation / soft nav).
  useEffect(() => {
    if (id || kindLocked || !resolvedKind) return;
    startTransition(() => { setSourceKind(resolvedKind); });
  }, [id, kindLocked, resolvedKind]);

  function changeNexora(sourceLineId: string, field: keyof NexoraEntry, value: string) {
    setNexoraEntries((current) =>
      current.map((row) => (row.sourceLineId === sourceLineId ? { ...row, [field]: value } : row)),
    );
  }

  const localEditableStatuses = new Set(["draft"]);
  const draftStatus =
    sourceKind === "local"
      ? (receipt ? localEditableStatuses.has(receipt.status) : creating)
      : receiving?.status === "draft" || creating;
  const readOnly = !draftStatus;

  async function saveLocal(action: "save" | "submit" | "confirm" | "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      if (!supplierId) throw new Error("Vui lòng chọn nhà cung cấp trước khi lưu phiếu nhập.");
      const ensured = [...localLines];
      // Local supplier inbound may start without manual lot selection.
      // We auto-create an internal lot per line before posting/saving.
      for (let i = 0; i < ensured.length; i += 1) {
        const line = ensured[i]!;
        if (line.batchId) {
          const chosen = batches.find((batch) => batch.id === line.batchId);
          if (chosen && chosen.sourceLocalSupplierId !== supplierId) {
            throw new Error("Lô đã chọn thuộc nhà cung cấp khác. Hãy tạo lô mới cho nguồn hàng này.");
          }
          continue;
        }
        const variant = variants.find((v) => v.id === line.productVariantId);
        if (!variant) throw new Error(t("inbound.linesIncomplete"));
        const code = `IN-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const createBatch = await adminApi("/api/v1/batches", {
          method: "POST",
          body: JSON.stringify({
            productVariantId: line.productVariantId,
            productId: variant.productId,
            localCode: code,
            sourceLocalSupplierId: supplierId,
            ...(line.supplierLotCode?.trim() ? { supplierLotCode: line.supplierLotCode.trim() } : {}),
          }),
        });
        if (!createBatch.ok) {
          const body = (await createBatch.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? t("inbound.saveFailed"));
        }
        const created = (await createBatch.json()).data as {
          id: string;
          version: number;
          qualityStatus?: string;
        };
        // New lots default to inspect; receipt submit/confirm requires available.
        if (created.qualityStatus !== "available") {
          const quality = await adminApi(`/api/v1/batches/${created.id}/quality-actions`, {
            method: "POST",
            headers: { "If-Match": String(created.version) },
            body: JSON.stringify({
              action: "mark_available",
              reason: "Local supplier inbound — ready to receive",
              version: created.version,
            }),
          });
          if (!quality.ok) {
            const body = (await quality.json().catch(() => null)) as { error?: string } | null;
            throw new Error(body?.error ?? "BATCH_QUALITY_BLOCKED");
          }
        }
        line.batchId = created.id;
      }
      setLocalLines(ensured);
      const lines = ensured.map((line) => ({
        warehouseId: line.warehouseId,
        productVariantId: line.productVariantId,
        batchId: line.batchId,
        uomId: line.uomId,
        quantity: line.quantity,
      }));
      if (lines.some((l) => !l.warehouseId || !l.productVariantId || !l.batchId || !l.uomId || !l.quantity)) {
        throw new Error(t("inbound.linesIncomplete"));
      }
      const payload = {
        lines,
        note: note.trim() || undefined,
        localSupplierId: supplierId || null,
      };
      let docId = receipt?.id;
      let version = receipt?.version;
      if (creating || !docId) {
        const res = await adminApi("/api/v1/receipts", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? t("inbound.saveFailed"));
        }
        const created = (await res.json()).data as ReceiptDoc;
        docId = created.id;
        version = created.version;
        setReceipt(created);
        setKindLocked(true);
        if (action === "save") {
          router.replace(`/trading/inbound/${created.id}?kind=local`);
          return;
        }
      } else if (
        receipt?.status === "draft" &&
        (action === "save" || action === "submit" || action === "confirm")
      ) {
        const res = await adminApi(`/api/v1/receipts/${docId}`, {
          method: "PATCH",
          headers: { "If-Match": String(version) },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? t("inbound.saveFailed"));
        }
        const updated = (await res.json()).data as ReceiptDoc;
        setReceipt(updated);
        version = updated.version;
      }
      if (action !== "save" && docId && version != null) {
        const routeAction =
          action === "submit" ? "submit" :
          action === "confirm" ? "confirm" :
          action === "approve" ? "approve" : "reject";
        const res = await adminApi(`/api/v1/receipts/${docId}/${routeAction}`, {
          method: "POST",
          headers: {
            "If-Match": String(version),
            ...(routeAction === "confirm" ? { "Idempotency-Key": crypto.randomUUID() } : {}),
          },
          body: "{}",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? t("inbound.confirmFailed"));
        }
        setReceipt((await res.json()).data as ReceiptDoc);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbound.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function saveNexora(action: "create" | "update" | "confirm" | "cancel") {
    setBusy(true);
    setError(null);
    try {
      if (action === "create") {
        const res = await adminApi("/api/v1/receivings", {
          method: "POST",
          headers: { "idempotency-key": crypto.randomUUID() },
          body: JSON.stringify({
            inboundMessageId: messageId,
            actualLines: nexoraEntries.map(
              ({ sourceLineId, actualQuantity, warehouseId, unit }) => ({
                sourceLineId,
                actualQuantity,
                warehouseId,
                unit,
              }),
            ),
            ...(reason.trim() ? { discrepancyReason: reason.trim() } : {}),
          }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? t("inbound.saveFailed"));
        }
        const created = (await res.json()).data as ReceivingDoc;
        setKindLocked(true);
        router.replace(`/trading/inbound/${created.id}?kind=nexora`);
        return;
      }
      if (!receiving) return;
      if (action === "update") {
        const res = await adminApi(`/api/v1/receivings/${receiving.id}`, {
          method: "PATCH",
          headers: { "if-match": String(receiving.version) },
          body: JSON.stringify({
            actualLines: nexoraEntries.map(
              ({ sourceLineId, actualQuantity, warehouseId }) => ({
                sourceLineId,
                actualQuantity,
                warehouseId,
              }),
            ),
            discrepancyReason: reason,
          }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? t("inbound.saveFailed"));
        }
        setReceiving((await res.json()).data as ReceivingDoc);
        return;
      }
      const res = await adminApi(`/api/v1/receivings/${receiving.id}/${action}`, {
        method: "POST",
        headers: {
          "if-match": String(receiving.version),
          ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}),
        },
        body: "{}",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? t("inbound.confirmFailed"));
      }
      setReceiving((await res.json()).data as ReceivingDoc);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbound.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function cancelLocal() {
    if (!receipt) return;
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi(`/api/v1/receipts/${receipt.id}/cancel`, {
        method: "POST",
        headers: { "If-Match": String(receipt.version) },
        body: "{}",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? t("inbound.cancelFailed"));
      }
      setReceipt((await res.json()).data as ReceiptDoc);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inbound.cancelFailed"));
    } finally {
      setBusy(false);
    }
  }

  const title = creating
    ? t("inbound.createTitle")
    : sourceKind === "local"
      ? (receipt?.documentNumber ?? t("inbound.detailTitle"))
      : (receiving?.documentNumber ?? t("inbound.detailTitle"));

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={title}
        description={t("inbound.formHint")}
        actions={
          <div className="flex flex-wrap gap-2">
            {readOnly
              && (receipt?.status === "confirmed" || receiving?.status === "confirmed")
              && (receipt?.lines?.[0]?.batchId || receiving?.lines?.[0]?.batchId) ? (
              <Button type="button" variant="outline" asChild>
                <Link
                  href={`/trace?batchId=${encodeURIComponent(
                    (receipt?.lines?.[0]?.batchId || receiving?.lines?.[0]?.batchId)!,
                  )}&documentId=${encodeURIComponent(
                    (receipt?.id || receiving?.id)!,
                  )}&direction=backward`}
                >
                  Truy xuất nguồn gốc
                </Link>
              </Button>
            ) : null}
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/inbound">{t("inbound.backToList")}</Link>
            </Button>
          </div>
        }
      />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="space-y-4 rounded-lg border border-border bg-card p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("inbound.sourceKind")}</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={sourceKind === "local" ? "default" : "outline"}
                disabled={kindLocked || readOnly}
                onClick={() => setSourceKind("local")}
              >
                {t("inbound.sourceLocal")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sourceKind === "nexora" ? "default" : "outline"}
                disabled={kindLocked || readOnly}
                onClick={() => setSourceKind("nexora")}
              >
                {t("inbound.sourceNexora")}
              </Button>
            </div>
          </div>

          {sourceKind === "local" ? (
            <div className="space-y-1.5">
              <Label>{t("inbound.localSupplier")}</Label>
              <div className="flex gap-2">
                <Select
                  value={supplierId || "__none__"}
                  onValueChange={(v) => {
                    setSupplierId(v === "__none__" ? "" : v);
                    setLocalLines((rows) => rows.map((row) => ({ ...row, batchId: "" })));
                  }}
                  disabled={readOnly}
                >
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder={t("inbound.localSupplierNone")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{t("inbound.localSupplierNone")}</SelectItem>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.displayName} ({s.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!readOnly ? (
                  <Button type="button" variant="outline" onClick={() => setSupplierModalOpen(true)}>
                    <Plus className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label>{t("inbound.inboundNotice")}</Label>
              <Select
                value={messageId || "__none__"}
                onValueChange={(v) => {
                  if (v === "__none__") {
                    setMessageId("");
                    setNexoraEntries([]);
                    return;
                  }
                  selectMessage(v);
                }}
                disabled={readOnly || !creating}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("inbound.pickNotice")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("inbound.pickNotice")}</SelectItem>
                  {messages.map((item) => (
                    <SelectItem key={item.messageId} value={item.messageId}>
                      {(item.partnerDisplayName
                        ? `${item.partnerDisplayName}`
                        : item.issuerInstanceId) +
                        ` · ${item.sourceDocument.id.slice(0, 8)} · ${item.receivingStatus ?? "pending_receipt"}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {sourceKind === "local" ? (
          <div className="space-y-1.5">
            <Label htmlFor="inbound-note">{t("inbound.note")}</Label>
            <Input
              id="inbound-note"
              value={note}
              disabled={readOnly}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("inbound.linesTitle")}</h2>
          <div className="flex flex-wrap items-center gap-3">
            {sourceKind === "local" && !readOnly ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setLocalLines((rows) => [
                    ...rows,
                    {
                      key: newLineKey(),
                      productVariantId: "",
                      batchId: "",
                      warehouseId: warehouses[0]?.id ?? "",
                      uomId: "",
                      quantity: "",
                    },
                  ])
                }
              >
                <Plus className="h-4 w-4" />
                {t("inbound.addLine")}
              </Button>
            ) : null}
          </div>
        </div>
        {sourceKind === "local" && !manualLot ? (
          <p className="text-xs text-muted-foreground">{t("inbound.lotAutoHint")}</p>
        ) : null}

        {sourceKind === "local" ? (
          <div className="space-y-3">
            {localLines.map((line) => {
              const variantBatches = batches.filter((b) =>
                b.productVariantId === line.productVariantId && b.sourceLocalSupplierId === supplierId);
              const uoms = uomsByVariant[line.productVariantId] ?? [];
              return (
                <div
                  key={line.key}
                  className={`grid gap-3 rounded-md border border-border/70 p-3 ${
                    manualLot ? "md:grid-cols-6" : "md:grid-cols-5"
                  }`}
                >
                  <div className="md:col-span-2 space-y-1">
                    <Label>{t("inbound.colProduct")}</Label>
                    <Select
                      value={line.productVariantId || "__none__"}
                      disabled={readOnly}
                      onValueChange={(v) => {
                        const next = v === "__none__" ? "" : v;
                        updateLocalLine(line.key, {
                          productVariantId: next,
                          batchId: "",
                          uomId: "",
                        });
                        if (next) void ensureUoms(next);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("inbound.pickProduct")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">{t("inbound.pickProduct")}</SelectItem>
                        {variants.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {manualLot ? (
                    <div className="space-y-1">
                      <Label>{t("inbound.colBatch")}</Label>
                      <Select
                        value={line.batchId || "__none__"}
                        disabled={readOnly}
                        onValueChange={(v) =>
                          updateLocalLine(line.key, { batchId: v === "__none__" ? "" : v })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t("inbound.pickBatchOptional")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">{t("inbound.pickBatchOptional")}</SelectItem>
                          {variantBatches.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.localCode}{b.supplierLotCode ? ` · Lô NCC ${b.supplierLotCode}` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {!manualLot ? (
                    <div className="space-y-1">
                      <Label htmlFor={`supplier-lot-${line.key}`}>Mã lô nhà cung cấp (nếu có)</Label>
                      <Input id={`supplier-lot-${line.key}`} value={line.supplierLotCode ?? ""}
                        maxLength={80} disabled={readOnly}
                        placeholder="Ví dụ: LOT-2026-01"
                        onChange={(event) => updateLocalLine(line.key,
                          { supplierLotCode: event.target.value })} />
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    <Label>{t("inbound.colWarehouse")}</Label>
                    <Select
                      value={line.warehouseId || "__none__"}
                      disabled={readOnly}
                      onValueChange={(v) =>
                        updateLocalLine(line.key, { warehouseId: v === "__none__" ? "" : v })
                      }
                    >
                      <SelectTrigger>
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
                  <div className="space-y-1">
                    <Label>{t("inbound.colQty")}</Label>
                    <Input
                      value={line.quantity}
                      disabled={readOnly}
                      onChange={(e) => updateLocalLine(line.key, { quantity: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("inbound.colUom")}</Label>
                    <div className="flex gap-1">
                      <Select
                        value={line.uomId || "__none__"}
                        disabled={readOnly}
                        onValueChange={(v) =>
                          updateLocalLine(line.key, { uomId: v === "__none__" ? "" : v })
                        }
                        onOpenChange={(open) => {
                          if (open && line.productVariantId) void ensureUoms(line.productVariantId);
                        }}
                      >
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="UOM" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">UOM</SelectItem>
                          {uoms.map((u) => (
                            <SelectItem key={u.uomId} value={u.uomId}>
                              {u.code ?? u.uomId.slice(0, 8)}
                              {u.isStockKeeping ? " *" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {!readOnly && localLines.length > 1 ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() =>
                            setLocalLines((rows) => rows.filter((r) => r.key !== line.key))
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {(message?.lots ??
              receiving?.lines.map((line) => ({
                sourceLineId: line.sourceLineId,
                quantity: line.sentQuantity,
                unit: "EA" as const,
                product: { productId: line.productId },
                productSnapshot: line.productName
                  ? { name: line.productName, sku: line.productSku ?? null }
                  : undefined,
                display: {
                  name: line.productName ?? null,
                  sku: line.productSku ?? null,
                  localProductId: line.productId,
                  localBatchId: line.batchId,
                },
                senderBatch: { batchId: "—" },
              })) ??
              []).map((lot) => {
              const entry = nexoraEntries.find((row) => row.sourceLineId === lot.sourceLineId);
              if (!entry) return null;
              const productName =
                lot.display?.name
                ?? lot.productSnapshot?.name
                ?? t("inbound.productNameUnknown");
              const productSku =
                lot.display?.sku
                ?? lot.productSnapshot?.sku
                ?? null;
              return (
                <div
                  key={lot.sourceLineId}
                  className="grid gap-3 rounded-md border border-border/70 p-3 md:grid-cols-4"
                >
                  <div className="md:col-span-4 space-y-1">
                    <div className="font-medium text-foreground">{productName}</div>
                    <div className="text-sm text-muted-foreground">
                      {t("inbound.colSku")}: {productSku || "—"} · {t("inbound.sentQty")}:{" "}
                      {lot.quantity} {lot.unit}
                    </div>
                    <p className="text-xs text-muted-foreground">{t("inbound.lotAutoBackendHint")}</p>
                  </div>
                  <div className="space-y-1">
                    <Label>{t("inbound.actualQty")}</Label>
                    <Input
                      type="number"
                      min="0"
                      step={lot.unit === "EA" ? "1" : "0.001"}
                      disabled={readOnly}
                      value={entry.actualQuantity}
                      onChange={(e) =>
                        changeNexora(lot.sourceLineId, "actualQuantity", e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <Label>{t("inbound.colWarehouse")}</Label>
                    <Select
                      value={entry.warehouseId || "__none__"}
                      disabled={readOnly}
                      onValueChange={(v) =>
                        changeNexora(
                          lot.sourceLineId,
                          "warehouseId",
                          v === "__none__" ? "" : v,
                        )
                      }
                    >
                      <SelectTrigger>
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
                </div>
              );
            })}
            {sourceKind === "nexora" && (message || receiving) ? (
              <div className="space-y-1.5">
                <Label>{t("inbound.discrepancyReason")}</Label>
                <Input
                  value={reason}
                  disabled={readOnly}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            ) : null}
          </div>
        )}
      </div>

      {(sourceKind === "local"
        ? creating || ["draft", "pending_approval", "approved"].includes(receipt?.status ?? "")
        : !readOnly) ? (
        <div className="flex flex-wrap gap-2">
          {sourceKind === "local" ? (
            <>
              <Button type="button" disabled={busy} onClick={() => void saveLocal("save")}>
                {t("inbound.saveDraft")}
              </Button>
              {receipt?.status === "draft" ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void saveLocal("submit")}
                  >
                    {t("inbound.submitApproval")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void saveLocal("confirm")}
                  >
                    {t("inbound.confirm")}
                  </Button>
                </>
              ) : null}
              {receipt?.status === "pending_approval" ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void saveLocal("approve")}
                  >
                    {t("inbound.approveReceipt")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void saveLocal("reject")}
                  >
                    {t("inbound.rejectReceipt")}
                  </Button>
                </>
              ) : null}
              {receipt?.status === "approved" ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void saveLocal("confirm")}
                >
                  {t("inbound.confirm")}
                </Button>
              ) : null}
              {receipt?.status && ["draft", "pending_approval", "approved"].includes(receipt.status) ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void cancelLocal()}
                >
                  {t("inbound.cancelDraft")}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {creating ? (
                <Button
                  type="button"
                  disabled={busy || !messageId}
                  onClick={() => void saveNexora("create")}
                >
                  {t("inbound.saveDraft")}
                </Button>
              ) : (
                <>
                  <Button type="button" disabled={busy} onClick={() => void saveNexora("update")}>
                    {t("inbound.saveDraft")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void saveNexora("confirm")}
                  >
                    {t("inbound.confirm")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void saveNexora("cancel")}
                  >
                    {t("inbound.cancelDraft")}
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      ) : null}

      <SupplierFormModal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        onSaved={(row) => {
          void loadCatalogs();
          if (row?.id) setSupplierId(row.id);
        }}
      />
    </section>
  );
}
