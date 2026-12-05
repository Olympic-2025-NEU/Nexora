// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { adminApi } from "@/app/lib/admin-api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { NativeSelect } from "@/app/components/ui/native-select";
import { PageHeader } from "@/app/components/ui/page-header";

type Entry = { warehouseId: string; productVariantId: string; batchId: string; countedQuantity: string; uomId: string };
type Line = Entry & { id: string; systemQuantity?: string; delta?: string; unit?: string; movementId: string | null };
type Stocktake = { id: string; documentNumber: string; status: string; version: number; note: string | null;
  totalVariance: string | null; lines: Line[] };
type Batch = { id: string; localCode: string; productVariantId: string;
  uoms: { id: string; name: string; isStockKeeping: boolean }[];
  balances: { warehouseId: string; indicativeBalance: string }[] };
type Options = { readAt: string; warehouses: { id: string; name: string }[]; batches: Batch[] };
const empty = (): Entry => ({ warehouseId: "", productVariantId: "", batchId: "", countedQuantity: "", uomId: "" });

function stocktakeStatusLabel(status: string): string {
  if (status === "draft") return "Nháp";
  if (status === "confirmed") return "Đã xác nhận";
  if (status === "cancelled") return "Đã hủy";
  return status;
}

export function StocktakesClient({ id, creating = false }: { id?: string; creating?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<Stocktake[]>([]);
  const [selected, setSelected] = useState<Stocktake | null>(null);
  const [options, setOptions] = useState<Options>({ readAt: "", warehouses: [], batches: [] });
  const [entries, setEntries] = useState<Entry[]>([empty()]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const response = await adminApi(id ? `/api/v1/stocktakes/${id}` : "/api/v1/stocktakes");
    if (!response.ok) throw new Error("Không tải được phiếu kiểm kê.");
    const body = await response.json();
    if (id) {
      const doc = body.data as Stocktake;
      setSelected(doc); setNote(doc.note ?? "");
      setEntries(doc.lines.map(({ warehouseId, batchId, productVariantId, countedQuantity, uomId }) => ({
        warehouseId, batchId, productVariantId, countedQuantity, uomId,
      })));
    } else setItems(body.data as Stocktake[]);
  }, [id]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load().catch((err: Error) => setError(err.message)); });
    return () => { active = false; };
  }, [load]);
  useEffect(() => {
    if (!creating && !id) return;
    void adminApi("/api/v1/stocktakes?options=1").then(async (response) => {
      if (!response.ok) throw new Error("Không tải được lô và kho.");
      setOptions((await response.json()).data as Options);
    }).catch((err: Error) => setError(err.message));
  }, [creating, id]);
  function update(index: number, patch: Partial<Entry>) {
    setEntries((rows) => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await adminApi(id ? `/api/v1/stocktakes/${id}` : "/api/v1/stocktakes", {
        method: id ? "PATCH" : "POST",
        headers: { ...(id ? { "if-match": String(selected?.version) } : {}) },
        body: JSON.stringify({ lines: entries, note }),
      });
      if (!response.ok) throw new Error((await response.json()).error ?? "Không lưu được phiếu kiểm kê.");
      const doc = (await response.json()).data as Stocktake;
      if (id) await load(); else router.push(`/trading/stocktakes/${doc.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi lưu phiếu kiểm kê."); }
    finally { setBusy(false); }
  }
  async function act(action: "confirm" | "cancel") {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const response = await adminApi(`/api/v1/stocktakes/${selected.id}/${action}`, {
        method: "POST", headers: { "if-match": String(selected.version),
          ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}) }, body: "{}",
      });
      if (!response.ok) throw new Error((await response.json()).error ?? "Không cập nhật được phiếu kiểm kê.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi xác nhận kiểm kê."); }
    finally { setBusy(false); }
  }
  const varianceLikely = entries.some((row) => {
    const batch = options.batches.find((item) => item.id === row.batchId);
    const system = batch?.balances.find((item) => item.warehouseId === row.warehouseId)?.indicativeBalance ?? "0";
    return row.countedQuantity !== "" && batch?.uoms.find((uom) => uom.id === row.uomId)?.isStockKeeping &&
      Number(row.countedQuantity) !== Number(system);
  });
  const editor = <form onSubmit={save} className="max-w-3xl space-y-4 rounded-lg border border-border bg-card p-5">
    <p className="text-sm text-muted-foreground">Tồn hiện tại chỉ tham khảo. Khi xác nhận, hệ thống sẽ đọc lại tồn. Đọc lúc {options.readAt || "đang tải"}.</p>
    {entries.map((row, index) => {
      const batch = options.batches.find((item) => item.id === row.batchId);
      const balance = batch?.balances.find((item) => item.warehouseId === row.warehouseId)?.indicativeBalance ?? "0.000";
      return <fieldset key={index} className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
        <legend className="px-1 text-sm font-semibold">Dòng {index + 1}</legend>
        <label className="block space-y-1.5 text-sm font-medium">Kho<NativeSelect required value={row.warehouseId}
          onChange={(event) => update(index, { warehouseId: event.target.value })}>
          <option value="">Chọn kho</option>{options.warehouses.map((item) =>
            <option key={item.id} value={item.id}>{item.name}</option>)}
        </NativeSelect></label>
        <label className="block space-y-1.5 text-sm font-medium">Lô hàng<NativeSelect required value={row.batchId}
          onChange={(event) => { const next = options.batches.find((item) => item.id === event.target.value);
            update(index, { batchId: event.target.value, productVariantId: next?.productVariantId ?? "",
              uomId: next?.uoms.find((item) => item.isStockKeeping)?.id ?? "" }); }}>
          <option value="">Chọn lô (kể cả lô chưa có tồn)</option>{options.batches.map((item) =>
            <option key={item.id} value={item.id}>{item.localCode}</option>)}
        </NativeSelect></label>
        <p className="text-sm text-muted-foreground">Tồn tham khảo: {balance}</p>
        <label className="block space-y-1.5 text-sm font-medium">Đã đếm<Input required type="text" inputMode="decimal"
          value={row.countedQuantity} onChange={(event) => update(index, { countedQuantity: event.target.value })} /></label>
        <label className="block space-y-1.5 text-sm font-medium">Đơn vị<NativeSelect required value={row.uomId}
          onChange={(event) => update(index, { uomId: event.target.value })}>
          <option value="">Chọn đơn vị</option>{batch?.uoms.map((item) =>
            <option key={item.id} value={item.id}>{item.name} {item.isStockKeeping ? "· đơn vị tồn" : "· đóng gói"}</option>)}
        </NativeSelect></label>
        {entries.length > 1 && <Button type="button" variant="outline" onClick={() =>
          setEntries((rows) => rows.filter((_, i) => i !== index))}>Xoá dòng</Button>}
      </fieldset>;
    })}
    <Button type="button" variant="outline" onClick={() => setEntries((rows) => [...rows, empty()])}>Thêm dòng</Button>
    <label className="block space-y-1.5 text-sm font-medium">Lý do chênh lệch (bắt buộc khi xác nhận có chênh lệch)
      <textarea className="min-h-24 w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-normal shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" maxLength={2000} value={note}
        onChange={(event) => setNote(event.target.value)} /></label>
    {varianceLikely && !note.trim() && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">Có chênh lệch ước tính. Nhập lý do trước khi xác nhận.</p>}
    <div><Button type="submit" disabled={busy}>{id ? "Lưu bản nháp" : "Tạo bản nháp"}</Button></div>
  </form>;
  return <section className="w-full space-y-6">
    <PageHeader title={selected?.documentNumber ?? (creating ? "Tạo phiếu kiểm kê" : "Kiểm kê theo lô")}
      description="Đếm thực tế theo lô và ghi nhận chênh lệch tồn kho."
      actions={creating || id
        ? <Button type="button" variant="outline" asChild><Link href="/trading/stocktakes">Danh sách kiểm kê</Link></Button>
        : <Button type="button" asChild><Link href="/trading/stocktakes/create">Tạo phiếu kiểm kê</Link></Button>}
    />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {creating && editor}
    {!id && !creating && (items.length ? <div className="overflow-x-auto rounded-lg border border-border bg-card"><table className="w-full min-w-[32rem] text-left text-sm">
      <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">Số phiếu</th><th className="px-3 py-2.5 font-semibold">Trạng thái</th><th className="px-3 py-2.5 font-semibold">Tổng chênh tuyệt đối</th></tr></thead>
      <tbody>{items.map((doc) => <tr key={doc.id} className="border-b border-border/70 hover:bg-muted/20"><td className="px-3 py-2.5"><Link className="font-medium text-orange-700 hover:underline dark:text-orange-400" href={`/trading/stocktakes/${doc.id}`}>{doc.documentNumber}</Link></td><td className="px-3 py-2.5">{stocktakeStatusLabel(doc.status)}</td><td className="px-3 py-2.5">{doc.totalVariance ?? "Chưa xác nhận"}</td></tr>)}</tbody>
    </table></div> : <p className="rounded-lg border border-dashed border-border bg-card px-6 py-10 text-sm text-muted-foreground">Chưa có phiếu kiểm kê.</p>)}
    {selected && <section className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-5 text-sm"><span className="text-muted-foreground">Trạng thái: </span><strong>{stocktakeStatusLabel(selected.status)}</strong></div>
      {selected.status === "draft" ? editor : <>
        <p className="text-sm"><span className="text-muted-foreground">Lý do: </span>{selected.note || "Không chênh lệch"}</p>
        <div className="overflow-x-auto rounded-lg border border-border bg-card"><table className="w-full min-w-[48rem] text-left text-sm"><thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">Lô / kho</th><th className="px-3 py-2.5 font-semibold">Hệ thống</th><th className="px-3 py-2.5 font-semibold">Đã đếm</th><th className="px-3 py-2.5 font-semibold">Chênh lệch</th><th className="px-3 py-2.5 font-semibold">Mã điều chỉnh</th></tr></thead>
          <tbody>{selected.lines.map((line) => {
            const batchCode = options.batches.find((b) => b.id === line.batchId)?.localCode ?? "Lô đã gắn";
            const whName = options.warehouses.find((w) => w.id === line.warehouseId)?.name ?? "Kho";
            return <tr key={line.id} className="border-b border-border/70">
              <td className="px-3 py-2.5" title={line.batchId}>{batchCode} · {whName}</td><td className="px-3 py-2.5">{line.systemQuantity ?? "—"}</td>
              <td className="px-3 py-2.5">{line.countedQuantity} {line.unit}</td><td className="px-3 py-2.5">{line.delta ?? "—"}</td><td className="px-3 py-2.5" title={line.movementId ?? undefined}>{line.movementId ? "Đã điều chỉnh" : "Không điều chỉnh"}</td>
            </tr>;
          })}</tbody></table></div>
      </>}
      {selected.status === "draft" && <div className="flex flex-wrap gap-2">
        <Button disabled={busy || note !== (selected.note ?? "") || (varianceLikely && !selected.note?.trim())}
          onClick={() => void act("confirm")}>Xác nhận kiểm kê</Button>
        <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>Huỷ bản nháp</Button>
      </div>}
    </section>}
  </section>;
}
