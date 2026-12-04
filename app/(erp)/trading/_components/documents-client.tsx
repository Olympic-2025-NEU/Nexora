// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useCallback, useEffect, useState, type FormEvent } from "react";
import { adminApi } from "@/app/lib/admin-api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { NativeSelect } from "@/app/components/ui/native-select";
import { PageHeader } from "@/app/components/ui/page-header";
import { useT } from "@/app/i18n/LocaleProvider";

type Kind = "receipts" | "issues";
type Document = { id: string; documentNumber: string; status: string; version: number;
  purpose?: "other" | "sale" | "partner_transfer" | null; createdAt: string;
  approval?: { state: string; lineHash: string; processInstanceId: string | null;
    processDefinitionVersion: number | null; history: { action: string; at: string;
      before: unknown; after: unknown }[] } | null; lines: { id: string; stockQuantity?: string; quantity: string;
    warehouseId: string; batchId: string; productVariantId: string; uomId: string;
    sources?: { sourceLineId: string; quantity: string }[] }[] };
type Batch = { id: string; productVariantId: string; localCode: string; expiresOn?: string };
type Variant = { id: string; label: string; productId: string };
type Balance = { warehouseId: string; batchId: string; quantity: string };
type Uom = { uomId: string; factorToStockUom: string; isStockKeeping: boolean };
type IssueSourceOption = { sourceLineId: string; documentNumber: string;
  documentType: string; availableQuantity: string; uomId: string };

function scaled(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(1000) + BigInt(fraction.padEnd(3, "0").slice(0, 3));
}
function display(value: bigint) { return `${value / BigInt(1000)}.${String(value % BigInt(1000)).padStart(3, "0")}`; }

export function DocumentsClient({ kind, id, creating = false }: { kind: Kind; id?: string; creating?: boolean }) {
  const router = useRouter();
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
  const [purpose, setPurpose] = useState<"other" | "sale" | "partner_transfer">("other");
  const [selected, setSelected] = useState<Document | null>(null);
  const [transferEligible, setTransferEligible] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id && !creating) {
      const list = await adminApi(`/api/v1/${kind}`);
      if (!list.ok) throw new Error("Không tải được danh sách chứng từ.");
      setDocs(((await list.json()).data ?? []) as Document[]);
      return;
    }
    const [products, lots, warehousesResult, stocks] = await Promise.all([
      adminApi("/api/v1/products?limit=50"), adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/warehouses?limit=100"),
      ...(creating ? [adminApi("/api/v1/inventory/balances?limit=100")] : []),
    ]);
    if (![products, lots, warehousesResult, ...(stocks ? [stocks] : [])].every((res) => res.ok)) {
      throw new Error("Không tải được dữ liệu chứng từ hoặc danh mục.");
    }
    const productsData = (await products.json()).data as { id: string; name: string }[];
    const variantPages = await Promise.all(productsData.map(async (product) => {
      const response = await adminApi(`/api/v1/products/${product.id}/variants`);
      if (!response.ok) return [];
      return ((await response.json()).data as {
        id: string; sku: string | null; barcode?: string | null;
      }[]).map((variant) => ({
        id: variant.id,
        productId: product.id,
        label: `${product.name} · ${variant.sku ?? variant.barcode ?? product.name}`,
      }));
    }));
    setVariants(variantPages.flat());
    setBatches(((await lots.json()).data ?? []) as Batch[]);
    setWarehouses(((await warehousesResult.json()).data ?? []) as { id: string; name: string }[]);
    if (stocks) setBalances(((await stocks.json()).data ?? []) as Balance[]);
  }, [kind, id, creating]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void load().catch((err: Error) => setError(err.message)).finally(() => {
      if (!cancelled) setLoading(false);
    }); });
    return () => { cancelled = true; };
  }, [load]);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void adminApi(`/api/v1/${kind}/${id}`).then(async (response) => {
      if (!response.ok) throw await responseError(response);
      if (!cancelled) setSelected((await response.json()).data as Document);
    }).catch((err: Error) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [id, kind]);
  useEffect(() => {
    if (!variantId) return;
    void adminApi(`/api/v1/variants/${variantId}/uoms`).then(async (response) => {
      if (!response.ok) throw new Error("Không tải được đơn vị tính.");
      const rows = ((await response.json()).data ?? []) as Uom[];
      setUoms(rows);
      setUomId(rows.find((row) => row.isStockKeeping)?.uomId ?? "");
    }).catch((err: Error) => setError(err.message));
  }, [variantId]);
  useEffect(() => {
    if (kind !== "issues" || !batchId || !warehouseId) return;
    let cancelled = false;
    void adminApi(`/api/v1/lots/${batchId}/issue-sources?warehouseId=${warehouseId}`)
      .then(async (response) => {
        if (!response.ok) throw await responseError(response);
        const body = await response.json() as { data: IssueSourceOption[];
          page: { nextCursor: string | null } };
        if (!cancelled) { setIssueSources(body.data); setNextSourceCursor(body.page.nextCursor); }
      }).catch((err: Error) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [kind, batchId, warehouseId]);
  useEffect(() => {
    const ready = kind === "issues" && selected?.status === "confirmed"
      && selected.purpose === "partner_transfer";
    if (!ready || !selected) {
      startTransition(() => { setTransferEligible(false); });
      return;
    }
    let cancelled = false;
    void adminApi("/api/v1/transfers?options=1").then(async (response) => {
      if (!response.ok) return;
      const body = await response.json() as { data: { issues: { id: string }[] } };
      if (!cancelled) {
        setTransferEligible(body.data.issues.some((row) => row.id === selected.id));
      }
    }).catch(() => { if (!cancelled) setTransferEligible(false); });
    return () => { cancelled = true; };
  }, [kind, selected]);

  async function moreSources() {
    if (!nextSourceCursor) return;
    try {
      const response = await adminApi(`/api/v1/lots/${batchId}/issue-sources?warehouseId=${warehouseId}&cursor=${nextSourceCursor}`);
      if (!response.ok) throw await responseError(response);
      const body = await response.json() as { data: IssueSourceOption[];
        page: { nextCursor: string | null } };
      setIssueSources((previous) => [...previous, ...body.data]);
      setNextSourceCursor(body.page.nextCursor);
    } catch (err) { setError(err instanceof Error ? err.message : "Không tải được nguồn nhập."); }
  }

  const balance = balances.find((row) => row.batchId === batchId && row.warehouseId === warehouseId)?.quantity ?? "0.000";
  const preview = selected?.status === "draft" && selected.lines[0]?.stockQuantity;
  const after = preview && selected.lines[0]?.batchId === batchId &&
    selected.lines[0]?.warehouseId === warehouseId
    ? display(scaled(balance) + (kind === "receipts" ? BigInt(1) : -BigInt(1)) * scaled(preview)) : null;
  const statusLabel = (status: string) => status === "draft" ? t("trading.statusDraft")
    : status === "pending_approval" ? t("trading.statusPendingApproval")
    : status === "approved" ? t("trading.statusApproved")
    : status === "confirmed" ? t("trading.statusConfirmed")
    : status === "cancelled" ? t("trading.statusCancelled") : status;
  const purposeLabel = (value: Document["purpose"]) => value === "partner_transfer"
    ? t("trading.purposePartnerTransfer") : value === "sale"
      ? t("trading.purposeSale") : t("trading.purposeOther");

  function parseQty(value: string): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return NaN;
    return Math.round(n * 1000) / 1000;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      let lines: {
        warehouseId: string;
        productVariantId: string;
        batchId: string;
        quantity: string;
        uomId: string;
        sources?: { sourceLineId: string; quantity: string }[];
      }[];

      if (manualLot && batchId) {
        lines = [{
          warehouseId, productVariantId: variantId, batchId, quantity, uomId,
          ...(kind === "issues" && sourceRows.length ? { sources: sourceRows } : {}),
        }];
      } else if (kind === "issues") {
        const qty = parseQty(quantity);
        if (!Number.isFinite(qty)) throw new Error("Số lượng không hợp lệ.");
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
        const out: typeof lines = [];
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
          throw new Error("Không đủ tồn theo lô. Bật chọn lô thủ công hoặc giảm số lượng.");
        }
        lines = out;
      } else {
        // Receipts: auto-create an internal lot when none selected.
        const variant = variants.find((row) => row.id === variantId);
        if (!variant) throw new Error("Chưa chọn biến thể.");
        const createBatch = await adminApi("/api/v1/batches", {
          method: "POST",
          body: JSON.stringify({
            productVariantId: variantId,
            productId: variant.productId,
            localCode: `AUTO-${Date.now().toString(36).toUpperCase()}`,
          }),
        });
        if (!createBatch.ok) throw await responseError(createBatch);
        const created = (await createBatch.json()).data as { id: string };
        lines = [{
          warehouseId,
          productVariantId: variantId,
          batchId: created.id,
          quantity,
          uomId,
        }];
      }

      const input = {
        lines,
        ...(kind === "issues" ? { purpose } : {}),
      };
      const response = await adminApi(`/api/v1/${kind}`, { method: "POST", body: JSON.stringify(input) });
      if (!response.ok) throw await responseError(response);
      const doc = (await response.json()).data as Document;
      setSelected(doc);
      await load();
      if (creating && kind === "issues") router.push(`/trading/issues/${doc.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi tạo chứng từ."); }
    finally { setBusy(false); }
  }

  async function act(action: "submit" | "confirm" | "cancel") {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const response = await adminApi(`/api/v1/${kind}/${selected.id}/${action}`, {
        method: "POST", headers: { "if-match": String(selected.version),
          ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}) },
        body: "{}",
      });
      if (!response.ok) throw await responseError(response);
      const detail = await adminApi(`/api/v1/${kind}/${selected.id}`);
      if (!detail.ok) throw await responseError(detail);
      setSelected((await detail.json()).data as Document);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi cập nhật chứng từ."); }
    finally { setBusy(false); }
  }

  async function select(id: string) {
    try {
      const response = await adminApi(`/api/v1/${kind}/${id}`);
      if (!response.ok) throw await responseError(response);
      setSelected((await response.json()).data as Document);
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi tải chứng từ."); }
  }

  return <section className="w-full space-y-6">
    <PageHeader
      title={kind === "receipts" ? t("inbound.title") : id ? selected?.documentNumber ?? t("trading.issueTitle") : creating ? t("trading.issueCreateTitle") : t("trading.issueTitle")}
      description={kind === "receipts" ? t("inbound.hint") : t("trading.issueHint")}
      actions={<div className="flex flex-wrap gap-2">
        {id || creating ? <Button type="button" variant="outline" asChild><Link href="/trading/issues">{t("trading.issueBackToList")}</Link></Button> : <>
          <Button type="button" variant="outline" asChild><Link href="/trading/approvals">{t("trading.partnerOutboundApprovals")}</Link></Button>
          <Button type="button" asChild><Link href="/trading/issues/create"><Plus className="h-4 w-4" />{t("trading.issueCreateTitle")}</Link></Button>
        </>}
      </div>}
    />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {creating && <form onSubmit={submit} className="grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
      <label className="space-y-1.5 text-sm font-medium">{t("trading.issueVariant")}<NativeSelect value={variantId} required
        onChange={(event) => { setVariantId(event.target.value); setBatchId("");
          setIssueSources([]); setSourceRows([]); setNextSourceCursor(null); }}>
        <option value="">{t("trading.issuePickVariant")}</option>{variants.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
      </NativeSelect></label>
      <label className="space-y-1.5 text-sm font-medium">{t("inbound.colWarehouse")}<NativeSelect value={warehouseId} required onChange={(event) => {
        setWarehouseId(event.target.value); setIssueSources([]); setSourceRows([]); setNextSourceCursor(null);
      }}>
        <option value="">{t("inbound.pickWarehouse")}</option>{warehouses.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </NativeSelect>
        {warehouses.length === 0 && <p className="mt-1 text-sm text-destructive" role="status">
          {t("trading.issueNoWarehouse")}
        </p>}
      </label>
      <label className="space-y-1.5 text-sm font-medium">{t("inbound.colQty")}<Input required type="text" inputMode="decimal" value={quantity}
        onChange={(event) => setQuantity(event.target.value)} /></label>
      <label className="space-y-1.5 text-sm font-medium">{t("inbound.colUom")}<NativeSelect value={uomId} required onChange={(event) => setUomId(event.target.value)}>
        {uoms.map((row) => <option key={row.uomId} value={row.uomId}>
          {row.isStockKeeping ? t("trading.issueStockUom") : t("trading.issuePackUom")} · {row.factorToStockUom}
        </option>)}
      </NativeSelect></label>
      <p className="sm:col-span-2 text-xs text-muted-foreground">{kind === "issues" ? t("trading.lotAutoHint") : t("inbound.lotAutoHint")}</p>
      <label className="sm:col-span-2 flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={manualLot} onChange={(event) => {
          const on = event.target.checked;
          setManualLot(on);
          if (!on) {
            setBatchId("");
            setIssueSources([]);
            setSourceRows([]);
            setNextSourceCursor(null);
          }
        }} />
        {t("trading.lotManualToggle")}
      </label>
      {manualLot && <label className="space-y-1.5 text-sm font-medium sm:col-span-2">{t("trading.lotManualLabel")}<NativeSelect value={batchId} required onChange={(event) => {
        setBatchId(event.target.value); setIssueSources([]); setSourceRows([]); setNextSourceCursor(null);
      }}>
        <option value="">{t("trading.issuePickLot")}</option>{batches.filter((row) => row.productVariantId === variantId).map((row) =>
          <option key={row.id} value={row.id}>{row.localCode} · {row.expiresOn ?? "—"} · {balances.filter((b) => b.batchId === row.id).map((b) => b.quantity).join(", ") || "0"}</option>)}
      </NativeSelect></label>}
      {kind === "issues" && <label className="space-y-1.5 text-sm font-medium sm:col-span-2">{t("trading.issuePurpose")}<NativeSelect value={purpose}
        onChange={(event) => setPurpose(event.target.value as typeof purpose)}>
        <option value="other">{t("trading.purposeOther")}</option><option value="sale">{t("trading.purposeSale")}</option><option value="partner_transfer">{t("trading.purposePartnerTransfer")}</option>
      </NativeSelect>
        {purpose === "partner_transfer" && <p className="mt-1 text-sm text-muted-foreground">{t("trading.issuePartnerHint")} <Link className="underline" href="/trading/partner-outbound">{t("trading.partnerOutboundTitle")}</Link></p>}
      </label>}
      {kind === "issues" && manualLot && <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-4 sm:col-span-2">
        <h2 className="font-semibold">{t("trading.issueSourcesTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("trading.issueSourcesHint")}</p>
        {sourceRows.map((row, index) => <div key={index} className="flex flex-wrap items-center gap-2">
          <NativeSelect className="min-w-56 flex-1" required value={row.sourceLineId}
            onChange={(event) => setSourceRows((previous) => previous.map((item, i) =>
              i === index ? { ...item, sourceLineId: event.target.value } : item))}>
            <option value="">{t("trading.issuePickSource")}</option>
            {issueSources.filter((source) => source.uomId ===
              (uoms.find((unit) => unit.isStockKeeping)?.uomId ?? uomId))
              .map((source) => <option key={source.sourceLineId} value={source.sourceLineId}>
                {source.documentNumber} · {source.availableQuantity}
              </option>)}
          </NativeSelect>
          <Input className="w-36" aria-label={`Số lượng nguồn ${index + 1}`}
            type="text" inputMode="decimal" required value={row.quantity}
            onChange={(event) => setSourceRows((previous) => previous.map((item, i) =>
              i === index ? { ...item, quantity: event.target.value } : item))} />
          <Button type="button" variant="outline" onClick={() => setSourceRows((previous) =>
            previous.filter((_, i) => i !== index))}>{t("trading.issueRemoveSource")}</Button>
        </div>)}
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!batchId || !warehouseId}
          onClick={() => setSourceRows((previous) => [...previous, { sourceLineId: "", quantity: "" }])}>{t("trading.issueAddSource")}</Button>
          {nextSourceCursor && <Button type="button" variant="outline" onClick={() => void moreSources()}>{t("trading.issueLoadMoreSources")}</Button>}
        </div>
      </section>}
      {manualLot && batchId ? (
        <p className="text-sm text-muted-foreground sm:col-span-2">{t("trading.issueBalanceBefore")}: {balance} · {t("trading.issueConvertedQty")}: {after ? preview : "—"} · {t("trading.issueBalanceAfter")}: {after ?? "—"}</p>
      ) : <p className="text-sm text-muted-foreground sm:col-span-2">{t("trading.issueAutoLotNote")}</p>}
      <div className="sm:col-span-2"><Button disabled={busy} type="submit">{t("trading.issueCreateDraft")}</Button></div>
    </form>}
    {selected && !creating && <section className="space-y-5 rounded-lg border border-border bg-card p-5">
      <div className="grid gap-4 text-sm sm:grid-cols-3">
        <div><p className="text-xs text-muted-foreground">{t("trading.colStatus")}</p><p className="mt-1 font-medium">{statusLabel(selected.status)}</p></div>
        <div><p className="text-xs text-muted-foreground">{t("trading.issuePurpose")}</p><p className="mt-1">{purposeLabel(selected.purpose)}</p></div>
        <div><p className="text-xs text-muted-foreground">{t("trading.colTime")}</p><p className="mt-1">{new Date(selected.createdAt).toLocaleDateString("vi-VN")}</p></div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>
            <th className="px-3 py-2.5 font-semibold">{t("trading.issueVariant")}</th>
            <th className="px-3 py-2.5 font-semibold">{t("trading.lotManualLabel")}</th>
            <th className="px-3 py-2.5 font-semibold">{t("inbound.colWarehouse")}</th>
            <th className="px-3 py-2.5 text-right font-semibold">{t("inbound.colQty")}</th>
          </tr></thead>
          <tbody>{selected.lines.map((line) => <tr key={line.id} className="border-b border-border/70">
            <td className="px-3 py-2.5">{variants.find((row) => row.id === line.productVariantId)?.label ?? line.productVariantId}</td>
            <td className="px-3 py-2.5">{batches.find((row) => row.id === line.batchId)?.localCode ?? line.batchId}</td>
            <td className="px-3 py-2.5">{warehouses.find((row) => row.id === line.warehouseId)?.name ?? line.warehouseId}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{line.quantity}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {kind === "issues" && selected.purpose === "partner_transfer" ? (
        <p className="text-sm">
          <Link
            className="underline"
            href={`/trading/partner-outbound?issueId=${encodeURIComponent(selected.id)}`}
          >
            {t("trading.partnerOutboundContinueWizard")}
          </Link>
          {" — "}{t("trading.issueContinueHint")}
        </p>
      ) : null}
      {kind === "issues" && selected.lines.some((line) => !line.sources?.length) ? (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t("trading.partnerOutboundMissingSources")}
        </p>
      ) : null}
      {kind === "issues" && selected.status === "pending_approval" && (
        <p className="text-sm text-muted-foreground">
          {t("trading.issuePendingHint")}{" "}
          <Link className="underline" href="/trading/approvals">
            {t("trading.partnerOutboundApprovals")}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {selected.status === "draft" && kind === "receipts" && <Button disabled={busy} onClick={() => void act("confirm")}>{t("inbound.confirm")}</Button>}
        {selected.status === "draft" && kind === "issues" && <Button disabled={busy} onClick={() => void act("submit")}>{t("trading.partnerOutboundSubmit")}</Button>}
        {selected.status === "approved" && kind === "issues" && <Button disabled={busy || selected.approval?.state !== "approved"}
          onClick={() => void act("confirm")}>{t("trading.partnerOutboundConfirmIssue")}</Button>}
        {["draft", "pending_approval", "approved"].includes(selected.status) && <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>{t("trading.partnerOutboundCancel")}</Button>}
        <Button type="button" variant="outline" onClick={() => void select(selected.id)}>{t("trading.approvalsReload")}</Button>
        {selected.status === "confirmed" && selected.lines.some((line) => line.batchId) ? (
          <ul className="w-full space-y-1 text-sm">
            {selected.lines.filter((line) => line.batchId).map((line) => (
              <li key={line.id}>
                <Link
                  className="underline"
                  href={`/trace?batchId=${encodeURIComponent(line.batchId!)}&documentId=${encodeURIComponent(selected.id)}&direction=${kind === "issues" ? "forward" : "backward"}`}
                >
                  {t("trading.issueTraceLot")} {batches.find((row) => row.id === line.batchId)?.localCode ?? t("trading.lotManualLabel")}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {kind === "issues" && selected.status === "confirmed" && selected.purpose === "partner_transfer"
        && transferEligible && <section className="space-y-2 rounded-lg border border-primary/40 bg-muted/30 p-4">
          <h2 className="font-semibold">{t("trading.issueNextStep")}</h2>
          <p className="text-sm">{t("trading.issueNextStepHint")}</p>
          <Button asChild><Link href={`/trading/partner-outbound?issueId=${encodeURIComponent(selected.id)}`}>
            {t("trading.partnerOutboundRecipient")}
          </Link></Button>
        </section>}
    </section>}
    {id && !selected && !error && <p className="text-sm text-muted-foreground">{t("admin.loading")}</p>}
    {!id && !creating && (loading ? <p className="text-sm text-muted-foreground">{t("admin.loading")}</p> : docs.length ? <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[38rem] text-left text-sm">
        <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>
          <th className="px-3 py-2.5 font-semibold">{t("trading.colNumber")}</th>
          <th className="px-3 py-2.5 font-semibold">{t("trading.colStatus")}</th>
          <th className="px-3 py-2.5 font-semibold">{t("trading.issuePurpose")}</th>
          <th className="px-3 py-2.5 font-semibold">{t("trading.colTime")}</th>
        </tr></thead>
        <tbody>{docs.map((doc) => <tr key={doc.id} className="border-b border-border/70 hover:bg-muted/20">
          <td className="px-3 py-2.5"><Link className="font-medium text-orange-700 hover:underline dark:text-orange-400" href={`/trading/issues/${doc.id}`}>{doc.documentNumber}</Link></td>
          <td className="px-3 py-2.5">{statusLabel(doc.status)}</td>
          <td className="px-3 py-2.5">{purposeLabel(doc.purpose)}</td>
          <td className="px-3 py-2.5 text-muted-foreground">{new Date(doc.createdAt).toLocaleDateString("vi-VN")}</td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="rounded-lg border border-dashed border-border bg-card px-6 py-10 text-sm text-muted-foreground">{t("trading.issueEmpty")}</div>)}
  </section>;
}

async function responseError(response: Response) {
  const body = await response.json() as { error?: string; details?: { requested: string; available: string } };
  if (body.error === "APPROVAL_NOT_CONFIRMED" || body.error === "APPROVAL_NOT_YET_APPROVED") {
    return new Error("Chưa đủ điều kiện xuất kho — tải lại phiếu rồi thử lại.");
  }
  if (body.error === "APPROVAL_LINE_MISMATCH" || body.error === "APPROVAL_LINES_CHANGED") {
    return new Error("Nội dung phiếu đã đổi sau khi duyệt — cần duyệt lại.");
  }
  if (response.status === 409 || body.error === "VERSION_CONFLICT") {
    return new Error("Phiếu đã thay đổi — tải lại rồi thử lại.");
  }
  if (body.error === "INSUFFICIENT_STOCK" && body.details) {
    return new Error(`Thiếu tồn: cần ${body.details.requested}, có ${body.details.available}`);
  }
  return new Error(body.error ?? `Lỗi (${response.status})`);
}
