// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Boxes, CalendarDays, ChevronRight, CircleAlert,
  PackageCheck, RefreshCw, Search, Warehouse } from "lucide-react";
import { adminApi } from "@/app/lib/admin-api";
import { traceHubHref } from "@/app/lib/trace-hub";

type Lot = { id: string; productName: string; localCode: string;
  supplierLotCode: string | null; sourceName: string;
  sourceKind: "local_supplier" | "nexora_partner" | "unknown";
  qualityStatus: string; receivedAt: string | null; receiptNumber: string | null;
  warehouseNames: string[]; stockQuantity: string; stockUnit: string;
  traceEventCount: number; traceState: "pending" | "source_unknown" | "legacy_mixed" | "recorded" };
type Page = { items: Lot[]; total: number; nextCursor: string | null };
type Option = { id: string; name?: string; displayName?: string };
type SourceFilter = "all" | Lot["sourceKind"];

const filters: { value: SourceFilter; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "local_supplier", label: "Nhà cung cấp" },
  { value: "nexora_partner", label: "Đối tác Nexora" },
  { value: "unknown", label: "Thiếu nguồn" },
];

function dateText(value: string | null) {
  return value ? new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit", month: "2-digit", year: "numeric" }) : "Chưa có ngày nhập";
}

function traceLabel(lot: Lot) {
  if (lot.traceState === "legacy_mixed") return "Lô cũ đã gộp · cần đối soát";
  if (lot.traceState === "pending") return "Đang tạo lịch sử";
  if (lot.traceState === "source_unknown") return "Cần đối soát nguồn";
  return "Có lịch sử truy xuất";
}

export function LotDashboardClient({ selectedBatchId }: { selectedBatchId: string }) {
  const router = useRouter();
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const [sourceKind, setSourceKind] = useState<SourceFilter>("all");
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [items, setItems] = useState<Lot[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([adminApi("/api/v1/local-suppliers?status=active&limit=100"),
      adminApi("/api/v1/warehouses?limit=100")]).then(async ([supplierResponse, warehouseResponse]) => {
      if (!active) return;
      if (supplierResponse.ok) setSuppliers(((await supplierResponse.json()).data ?? []) as Option[]);
      if (warehouseResponse.ok) setWarehouses(((await warehouseResponse.json()).data ?? []) as Option[]);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ limit: "12" });
    if (query) params.set("q", query);
    if (sourceKind !== "all") params.set("sourceKind", sourceKind);
    if (supplierId) params.set("supplierId", supplierId);
    if (warehouseId) params.set("warehouseId", warehouseId);
    if (cursor) params.set("cursor", cursor);
    void (async () => {
      setLoading(true); setError("");
      try {
        const response = await adminApi(`/api/v1/trace/lots?${params}`);
        const body = await response.json() as { data?: Page; error?: string };
        if (!response.ok || !body.data) throw new Error(body.error ?? "Không tải được danh sách lô.");
        if (!active) return;
        setItems((previous) => cursor ? [...previous, ...body.data!.items] : body.data!.items);
        setNextCursor(body.data.nextCursor); setTotal(body.data.total);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Không tải được danh sách lô.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [query, sourceKind, supplierId, warehouseId, cursor, refresh]);

  const counts = useMemo(() => ({
    pending: items.filter((lot) => lot.traceState === "pending").length,
    unknown: items.filter((lot) => ["source_unknown", "legacy_mixed"].includes(lot.traceState)).length,
    ready: items.filter((lot) => lot.traceState === "recorded").length,
  }), [items]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCursor(null); setQuery(draftQuery.trim()); setRefresh((value) => value + 1);
  }
  function changeSource(value: SourceFilter) {
    setSourceKind(value); setCursor(null);
  }

  return <div className="space-y-6">
    <section className="relative overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-cyan-50 px-6 py-7 shadow-sm sm:px-8 dark:border-sky-900/60 dark:from-slate-950 dark:via-blue-950 dark:to-blue-900 dark:shadow-blue-950/20">
      <div className="absolute -right-10 -top-14 h-48 w-48 rounded-full bg-sky-300/25 blur-3xl dark:bg-sky-400/10" aria-hidden="true" />
      <div className="absolute -bottom-16 -left-8 h-40 w-40 rounded-full bg-cyan-200/30 blur-3xl dark:bg-cyan-500/10" aria-hidden="true" />
      <div className="relative max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sky-700 dark:text-sky-200">Nexora · Trace</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl dark:text-white">Theo dõi hành trình từng lô hàng</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base dark:text-blue-100">Mỗi lần nhập có một lô và số tồn riêng. Chọn một lô để xem nguồn cung ứng, các chứng từ và nơi hàng đã đi.</p>
      </div>
    </section>

    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Tổng quan danh sách lô">
      {[
        { label: "Lô theo bộ lọc", value: total, icon: Boxes, tone: "text-sky-700 bg-sky-100/80 dark:text-sky-200 dark:bg-sky-950" },
        { label: "Có lịch sử · đã tải", value: counts.ready, icon: PackageCheck, tone: "text-emerald-700 bg-emerald-100/80 dark:text-emerald-200 dark:bg-emerald-950" },
        { label: "Chờ đồng bộ · đã tải", value: counts.pending, icon: RefreshCw, tone: "text-amber-800 bg-amber-100/80 dark:text-amber-200 dark:bg-amber-950" },
        { label: "Cần đối soát · đã tải", value: counts.unknown, icon: CircleAlert, tone: "text-rose-700 bg-rose-100/80 dark:text-rose-200 dark:bg-rose-950" },
      ].map((stat) => (
        <div key={stat.label} className="rounded-xl border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <div className={`inline-flex rounded-lg p-2 ${stat.tone}`}>
              <stat.icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-2xl font-semibold tabular-nums text-foreground">{stat.value}</p>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{stat.label}</p>
        </div>
      ))}
    </div>

    <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-6" aria-label="Danh sách lô nhập">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-foreground">Lô hàng đã nhập</h2>
          <p className="mt-1 text-sm text-muted-foreground">Tìm theo tên sản phẩm, mã lô hoặc tên nhà cung cấp.</p></div>
        <button type="button" onClick={() => { setCursor(null); setRefresh((value) => value + 1); }}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground hover:bg-muted"
          aria-label="Làm mới danh sách"><RefreshCw className="h-4 w-4" /> Làm mới</button>
      </div>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><span className="sr-only">Tìm lô hàng</span>
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input value={draftQuery} onChange={(event) => setDraftQuery(event.target.value)}
            placeholder="Tên sản phẩm, mã lô, nhà cung cấp…" maxLength={80}
            className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm text-foreground outline-none ring-offset-background placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20" /></label>
        <button className="h-10 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90">Tìm kiếm</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Lọc nguồn nhập">
        {filters.map((filter) => <button key={filter.value} type="button"
          aria-pressed={sourceKind === filter.value} onClick={() => changeSource(filter.value)}
          className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${sourceKind === filter.value
            ? "bg-primary text-primary-foreground" : "border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{filter.label}</button>)}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted-foreground">Nhà cung cấp
          <select value={supplierId} onChange={(event) => { setSupplierId(event.target.value); setCursor(null); }}
            className="mt-1 block h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground">
            <option value="">Tất cả nhà cung cấp</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.displayName}</option>)}
          </select></label>
        <label className="text-xs font-medium text-muted-foreground">Kho
          <select value={warehouseId} onChange={(event) => { setWarehouseId(event.target.value); setCursor(null); }}
            className="mt-1 block h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground">
            <option value="">Tất cả kho được phép xem</option>
            {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
          </select></label>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}
      {loading && !items.length && <p role="status" className="mt-6 text-sm text-muted-foreground">Đang tải các lô nhập…</p>}
      {!loading && !items.length && !error && <div className="mt-6 rounded-xl border border-dashed border-border p-10 text-center">
        <Boxes className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 font-medium text-foreground">Chưa có lô phù hợp</p><p className="mt-1 text-sm text-muted-foreground">Hãy đổi bộ lọc hoặc xác nhận một phiếu nhập mới.</p>
      </div>}
      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {items.map((lot) => <button key={lot.id} type="button"
          onClick={() => router.push(traceHubHref({ batchId: lot.id }), { scroll: false })}
          className={`group rounded-xl border p-4 text-left transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-sm dark:hover:border-sky-700 ${selectedBatchId === lot.id
            ? "border-primary bg-sky-50/70 shadow-sm dark:bg-sky-950/40" : "border-border bg-background"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="truncate text-base font-semibold text-foreground">{lot.productName}</p>
              <p className="mt-1 text-sm text-muted-foreground">Lô nội bộ <strong className="text-foreground">{lot.localCode}</strong></p></div>
            <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200">{lot.sourceName}</span>
            <span className={`rounded-full border px-2.5 py-1 font-medium ${lot.traceState === "recorded"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : lot.traceState === "source_unknown" || lot.traceState === "legacy_mixed"
                ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
                : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}>{traceLabel(lot)}</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs">
            <div><p className="text-muted-foreground">Ngày nhập</p><p className="mt-1 flex items-center gap-1 font-medium text-foreground"><CalendarDays className="h-3.5 w-3.5" />{dateText(lot.receivedAt)}</p></div>
            <div><p className="text-muted-foreground">Tồn của riêng lô</p><p className="mt-1 font-semibold tabular-nums text-foreground">{lot.stockQuantity} {lot.stockUnit}</p></div>
            <div className="col-span-2"><p className="text-muted-foreground">Kho</p><p className="mt-1 flex items-center gap-1 font-medium text-foreground"><Warehouse className="h-3.5 w-3.5" />{lot.warehouseNames.join(", ") || "Chưa có tồn"}</p></div>
          </div>
          {lot.supplierLotCode && <p className="mt-3 text-xs text-muted-foreground">Mã lô phía nguồn: {lot.supplierLotCode}</p>}
          {lot.traceState === "legacy_mixed" && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">Dữ liệu cũ có nhiều lần nhập cùng lô. Cần đối soát trước khi dùng số tồn này để truy xuất theo từng lần nhập.</p>}
          <p className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">Xem hành trình <ArrowRight className="h-4 w-4" /></p>
        </button>)}
      </div>
      {nextCursor && <button type="button" disabled={loading} onClick={() => setCursor(nextCursor)}
        className="mt-5 w-full rounded-lg border border-border py-2.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50">{loading ? "Đang tải…" : "Xem thêm lô"}</button>}
    </section>
  </div>;
}
