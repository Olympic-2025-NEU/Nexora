// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Plus, Search, Trash2 } from "lucide-react";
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
import { cn } from "@/app/lib/cn";
import { useRefreshOnFocus } from "@/app/lib/use-refresh-on-focus";
import { SupplierFormModal } from "@/app/(erp)/trading/suppliers/_components/supplier-form-modal";
import type { LocalSupplierRow } from "@/app/(erp)/trading/suppliers/_components/types";

type SourceKind = "local" | "nexora";

type LocalLine = {
  key: string;
  productVariantId: string;
  productId?: string;
  batchId: string;
  warehouseId: string;
  uomId: string;
  quantity: string;
  supplierLotCode?: string;
  productLabel?: string;
};

type ProductHit = {
  id: string;
  name: string;
  isActive: boolean;
  primaryVariantId?: string | null;
  primarySku?: string | null;
  primaryBarcode?: string | null;
  baseUomId?: string | null;
  baseUomName?: string | null;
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
    uomName?: string | null;
    uomCode?: string | null;
  };
  senderBatch: { batchId: string };
};

function lotUnitLabel(lot: NexoraLot, t: (key: string) => string): string {
  const named = lot.display?.uomName?.trim() || lot.display?.uomCode?.trim();
  if (named) return named;
  if (lot.unit === "KG") return t("inbound.unitKg");
  if (lot.unit === "L") return t("inbound.unitLitre");
  return t("inbound.unitCount");
}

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
type UomOption = {
  uomId: string;
  isStockKeeping: boolean;
  code?: string | null;
  name?: string | null;
};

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

  // Local lines (cart); empty until products are searched and added.
  const [localLines, setLocalLines] = useState<LocalLine[]>([]);
  // An inbound line always gets a new internal stock lot. Its supplier code is metadata.
  const [uomsByVariant, setUomsByVariant] = useState<Record<string, UomOption[]>>({});
  const [receipt, setReceipt] = useState<ReceiptDoc | null>(null);
  const [productQuery, setProductQuery] = useState("");
  const [productSuggestions, setProductSuggestions] = useState<ProductHit[]>([]);
  const [productSearching, setProductSearching] = useState(false);
  const productSearchRef = useRef<HTMLInputElement>(null);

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
    const [wh, lots, supplierRes, products] = await Promise.all([
      adminApi("/api/v1/warehouses?limit=100"),
      adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/local-suppliers?status=active"),
      adminApi("/api/v1/products?limit=100"),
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
    // Lightweight variant map for edit/save productId resolution (not used as Select list).
    if (products.ok) {
      const productsData = ((await products.json()).data ?? []) as ProductHit[];
      setVariants(
        productsData
          .filter((p) => p.primaryVariantId)
          .map((p) => ({
            id: p.primaryVariantId!,
            productId: p.id,
            label: `${p.name}${p.primarySku ? ` · ${p.primarySku}` : ""}`,
          })),
      );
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
          doc.lines.map((line) => ({
            key: line.id,
            productVariantId: line.productVariantId,
            batchId: line.batchId,
            warehouseId: line.warehouseId,
            uomId: line.uomId,
            quantity: line.quantity ?? "",
          })),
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
          unit: "EA" as NexoraLot["unit"],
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

  useRefreshOnFocus(() => {
    void loadNexoraOptions();
  });

  const pendingMessages = useMemo(
    () =>
      messages.filter(
        (item) => !item.receivingStatus || item.receivingStatus === "pending_receipt",
      ),
    [messages],
  );

  async function ensureUoms(variantId: string) {
    if (!variantId || uomsByVariant[variantId]) return;
    const res = await adminApi(`/api/v1/variants/${variantId}/uoms`);
    if (!res.ok) return;
    const rows = ((await res.json()).data ?? []) as UomOption[];
    setUomsByVariant((prev) => ({ ...prev, [variantId]: rows }));
  }

  useEffect(() => {
    const variantIds = localLines.map((line) => line.productVariantId).filter(Boolean);
    queueMicrotask(() => {
      for (const variantId of variantIds) void ensureUoms(variantId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate UOMs when cart lines change
  }, [localLines.map((l) => l.productVariantId).join(",")]);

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
    setLocalLines((prev) => {
      const existing = prev.find((line) => line.productVariantId === variantId);
      if (existing) {
        return prev.map((line) =>
          line.productVariantId === variantId
            ? {
                ...line,
                quantity: String(Number(line.quantity || "0") + 1),
              }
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
          batchId: "",
          warehouseId: warehouses[0]?.id ?? "",
          uomId: product.baseUomId ?? "",
          quantity: "1",
          supplierLotCode: "",
        },
      ];
    });
    void ensureUoms(variantId);
    setProductQuery("");
    setProductSuggestions([]);
    productSearchRef.current?.focus();
  }

  function updateLocalLine(key: string, patch: Partial<LocalLine>) {
    setLocalLines((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  const supplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: s.id,
        label: `${s.displayName} (${s.code})`,
        keywords: s.code,
      })),
    [suppliers],
  );

  const docStatus =
    sourceKind === "local" ? (receipt?.status ?? (creating ? "new" : "")) : (receiving?.status ?? (creating ? "new" : ""));

  function statusBadgeLabel(status: string) {
    if (status === "new" || !status) return t("inbound.statusNew");
    if (status === "draft") return t("inbound.statusDraft");
    if (status === "pending_approval") return t("inbound.statusPendingApproval");
    if (status === "approved") return t("inbound.statusApproved");
    if (status === "confirmed") return t("inbound.statusConfirmed");
    if (status === "cancelled") return t("inbound.statusCancelled");
    return status;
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
        const productId =
          line.productId ?? variants.find((v) => v.id === line.productVariantId)?.productId;
        if (!productId) throw new Error(t("inbound.linesIncomplete"));
        const code = `IN-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const createBatch = await adminApi("/api/v1/batches", {
          method: "POST",
          body: JSON.stringify({
            productVariantId: line.productVariantId,
            productId,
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
          toastSuccess(t("inbound.toastSaved"));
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
        if (action === "save") toastSuccess(t("inbound.toastSaved"));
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
        toastSuccess(
          routeAction === "confirm"
            ? t("inbound.toastConfirmed")
            : routeAction === "submit"
              ? t("inbound.toastSubmitted")
              : routeAction === "approve"
                ? t("inbound.toastApproved")
                : t("inbound.toastRejected"),
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("inbound.saveFailed");
      setError(message);
      toastError(message);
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
        toastSuccess(t("inbound.toastSaved"));
        void loadNexoraOptions();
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
        toastSuccess(t("inbound.toastSaved"));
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
      if (action === "confirm") toastSuccess(t("inbound.toastConfirmed"));
      void loadNexoraOptions();
    } catch (err) {
      const message = err instanceof Error ? err.message : t("inbound.saveFailed");
      setError(message);
      toastError(message);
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

  const titleText = creating
    ? t("inbound.createTitle")
    : sourceKind === "local"
      ? (receipt?.documentNumber ?? t("inbound.detailTitle"))
      : (receiving?.documentNumber ?? t("inbound.detailTitle"));

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={
          <>
            <span>{titleText}</span>
            <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {statusBadgeLabel(docStatus)}
            </span>
          </>
        }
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

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div
        className="flex gap-1 border-b border-border"
        role="tablist"
        aria-label={t("inbound.sourceKind")}
      >
        {(
          [
            { id: "local" as const, label: t("inbound.sourceLocal") },
            { id: "nexora" as const, label: t("inbound.sourceNexora") },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={sourceKind === tab.id}
            disabled={kindLocked || readOnly}
            onClick={() => {
              setSourceKind(tab.id);
              if (creating) {
                router.replace(`/trading/inbound/new?kind=${tab.id}`, { scroll: false });
              }
            }}
            className={cn(
              "relative -mb-px px-4 py-2.5 text-sm font-medium transition",
              sourceKind === tab.id
                ? "border-b-2 border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground",
              (kindLocked || readOnly) && "cursor-not-allowed opacity-60",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {sourceKind === "local" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[16rem] flex-1 space-y-1.5">
              <Label>{t("inbound.localSupplier")}</Label>
              <div className="flex gap-2">
                <Combobox
                  className="flex-1"
                  value={supplierId}
                  onChange={(v) => {
                    setSupplierId(v);
                    setLocalLines((rows) => rows.map((row) => ({ ...row, batchId: "" })));
                  }}
                  options={supplierOptions}
                  placeholder={t("inbound.localSupplierNone")}
                  emptyLabel={t("inbound.localSupplierNone")}
                  emptyValue="__none__"
                  searchPlaceholder={t("inbound.supplierSearch")}
                  disabled={readOnly}
                />
                {!readOnly ? (
                  <Button type="button" variant="outline" onClick={() => setSupplierModalOpen(true)}>
                    <Plus className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="w-full max-w-xs space-y-1.5 sm:w-56">
              <Label htmlFor="inbound-note">{t("inbound.note")}</Label>
              <Input
                id="inbound-note"
                value={note}
                disabled={readOnly}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("inbound.notePlaceholder")}
              />
            </div>
          </div>

          {!readOnly ? (
            <div className="relative space-y-1.5">
              <Label htmlFor="inbound-product-search">{t("inbound.colProduct")}</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  ref={productSearchRef}
                  id="inbound-product-search"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (productSuggestions[0]) addProductFromSearch(productSuggestions[0]);
                    }
                  }}
                  placeholder={t("inbound.productSearch")}
                  className="pl-9"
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
              <p className="text-xs text-muted-foreground">{t("inbound.lotAutoHint")}</p>
            </div>
          ) : null}

          <div className="w-full space-y-2">
            <h2 className="text-sm font-semibold">{t("inbound.linesTitle")}</h2>
            {localLines.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                {t("inbound.cartEmpty")}
              </p>
            ) : (
              <div className="w-full overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[44rem] text-left text-sm">
                  <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("inbound.colProduct")}</th>
                      <th className="w-[9rem] px-3 py-2 font-medium">{t("inbound.supplierLotCode")}</th>
                      <th className="w-[7.5rem] px-3 py-2 font-medium">{t("inbound.colUom")}</th>
                      <th className="w-[6rem] px-3 py-2 font-medium">{t("inbound.colQty")}</th>
                      <th className="w-[10rem] px-3 py-2 font-medium">{t("inbound.colWarehouse")}</th>
                      <th className="w-10 px-2 py-2">
                        <span className="sr-only">{t("admin.actions")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {localLines.map((line) => {
                      const uoms = uomsByVariant[line.productVariantId] ?? [];
                      const label =
                        line.productLabel
                        ?? variants.find((v) => v.id === line.productVariantId)?.label
                        ?? line.productVariantId.slice(0, 8);
                      return (
                        <tr key={line.key} className="border-b border-border/70 last:border-0">
                          <td className="px-3 py-2.5 align-middle">
                            <p className="truncate font-medium">{label}</p>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <Input
                              id={`supplier-lot-${line.key}`}
                              value={line.supplierLotCode ?? ""}
                              maxLength={80}
                              disabled={readOnly}
                              placeholder="LOT-…"
                              className="h-8"
                              aria-label={t("inbound.supplierLotCode")}
                              onChange={(event) =>
                                updateLocalLine(line.key, { supplierLotCode: event.target.value })
                              }
                            />
                          </td>
                          <td className="px-3 py-2.5 align-middle">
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
                              disabled={readOnly}
                              aria-label={t("inbound.colQty")}
                              onChange={(e) => updateLocalLine(line.key, { quantity: e.target.value })}
                            />
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <Select
                              value={line.warehouseId || "__none__"}
                              disabled={readOnly}
                              onValueChange={(v) =>
                                updateLocalLine(line.key, { warehouseId: v === "__none__" ? "" : v })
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
                            {!readOnly ? (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                aria-label={t("pos.removeLine")}
                                onClick={() =>
                                  setLocalLines((rows) => rows.filter((r) => r.key !== line.key))
                                }
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("inbound.pendingReceiving")}</Label>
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
                <SelectValue placeholder={t("inbound.pickPendingReceiving")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{t("inbound.pickPendingReceiving")}</SelectItem>
                {pendingMessages.map((item) => (
                  <SelectItem key={item.messageId} value={item.messageId}>
                    {(item.partnerDisplayName
                      ? `${item.partnerDisplayName}`
                      : item.issuerInstanceId) +
                      ` · ${item.sourceDocument.id.slice(0, 8)} · ${t("inbound.statusAwaitingReceive")}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full space-y-2">
            <h2 className="text-sm font-semibold">{t("inbound.linesTitle")}</h2>
            {!(message || receiving) ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                {t("inbound.pickPendingReceiving")}
              </p>
            ) : (
              <div className="w-full overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("inbound.colProduct")}</th>
                      <th className="w-[7rem] px-3 py-2 font-medium">{t("inbound.sentQty")}</th>
                      <th className="w-[8rem] px-3 py-2 font-medium">{t("inbound.actualQty")}</th>
                      <th className="w-[12rem] px-3 py-2 font-medium">{t("inbound.colWarehouse")}</th>
                    </tr>
                  </thead>
                  <tbody>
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
                        <tr key={lot.sourceLineId} className="border-b border-border/70 last:border-0">
                          <td className="px-3 py-2.5 align-middle">
                            <p className="font-medium">{productName}</p>
                            <p className="text-xs text-muted-foreground">
                              {t("inbound.colSku")}: {productSku || "—"}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 align-middle tabular-nums text-muted-foreground">
                            {lot.quantity} {lotUnitLabel(lot, t)}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <Input
                              type="number"
                              min="0"
                              step={lot.unit === "EA" ? "1" : "0.001"}
                              disabled={readOnly}
                              value={entry.actualQuantity}
                              aria-label={t("inbound.actualQty")}
                              className="h-8"
                              onChange={(e) =>
                                changeNexora(lot.sourceLineId, "actualQuantity", e.target.value)
                              }
                            />
                          </td>
                          <td className="px-3 py-2.5 align-middle">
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
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {(message || receiving) ? (
              <div className="space-y-1.5 pt-2">
                <Label>{t("inbound.discrepancyReason")}</Label>
                <Input
                  value={reason}
                  disabled={readOnly}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {(sourceKind === "local"
        ? creating || ["draft", "pending_approval", "approved"].includes(receipt?.status ?? "")
        : !readOnly) ? (
        <div className="flex flex-wrap justify-end gap-2">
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
