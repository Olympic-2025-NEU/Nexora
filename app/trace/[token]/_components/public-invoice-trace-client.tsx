// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays, ChevronDown, CircleAlert, Package, Route, ShieldCheck } from "lucide-react";

type Line = {
  lineKey: string;
  productName: string;
  publicLotCode: string;
  quantity: string;
  unit: string;
  originSummary: string | null;
  expiresOn: string | null;
  safetyStatus: "normal" | "investigating" | "quarantined" | "recalled";
  journey: { state: string; gaps: string[]; steps: {
    type: string; occurredAt: string; verificationState: string }[] } | null;
  custodyRoute: string[];
  custodyTrailComplete: boolean;
};

type PortalView = {
  enterprise: { displayName: string; logoUrl: string | null };
  order: { publicRef: string; fulfilledAt: string };
  lines: Line[];
  asOf: string;
};

const ISSUE_OPTIONS = [
  { value: "damaged", label: "Hư hỏng / Biến chất" },
  { value: "expired", label: "Hết hạn / Cận date" },
  { value: "packaging_quantity", label: "Bao bì rách / Thiếu hàng" },
  { value: "counterfeit_suspect", label: "Nghi ngờ tem nhãn / Hàng giả" },
  { value: "other", label: "Khác" },
] as const;

const eventNames: Record<string, string> = {
  "trading.receipt.confirmed.v1": "Nhập kho",
  "trading.receiving.confirmed.v1": "Nhận hàng từ đối tác",
  "trading.issue.confirmed.v1": "Xuất kho",
  "trading.transfer.confirmed.v1": "Chuyển đến đối tác",
  "trading.sale.recorded.v1": "Đã bán",
  "transfer.announced.v1": "Thông báo chuyển hàng",
  "receipt.confirmed.v1": "Xác nhận nhận hàng",
  "downstream.impact.v1": "Thông tin từ bên nhận",
};

export function PublicInvoiceTraceClient(props: { token: string; initial: PortalView }) {
  const [view] = useState(props.initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [issueType, setIssueType] = useState<string>("damaged");
  const [qty, setQty] = useState("1");
  const [description, setDescription] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [submitted, setSubmitted] = useState<{ code: string; status: string } | null>(null);

  const recalled = view.lines.some((line) => line.safetyStatus === "recalled");
  const activeLine = view.lines.find((line) => line.lineKey === selected) ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("lineKey", selected);
      form.set("issueType", issueType);
      form.set("affectedQuantity", qty);
      form.set("description", description);
      form.set("reporterName", name);
      form.set("reporterContact", contact);
      if (files) {
        Array.from(files).slice(0, 5).forEach((file) => form.append("evidence", file));
      }
      const response = await fetch(
        `/api/v1/public/orders/trace/${encodeURIComponent(props.token)}/incidents`,
        { method: "POST", body: form },
      );
      const body = await response.json() as {
        data?: { incidentCode: string; status: string; evidenceCount?: number };
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      setSubmitted({ code: body.data!.incidentCode, status: body.data!.status });
      setSelected(null);
      setFiles(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "SUBMIT_FAILED");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-3xl">
      {recalled ? (
        <div role="alert" className="mb-6 rounded-lg border-2 border-red-600 bg-red-50 p-4">
          <p className="font-semibold text-red-800">Cảnh báo thu hồi</p>
          <p className="mt-1 text-sm text-red-700">
            Một hoặc nhiều lô trên hóa đơn đang bị thu hồi. Vui lòng liên hệ đơn vị bán để được hướng dẫn.
          </p>
        </div>
      ) : null}

      <header className="rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-6 text-white shadow-xl shadow-slate-900/10 sm:p-9">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-sky-200"><ShieldCheck className="h-4 w-4" /> Nexora · Truy xuất đơn hàng</p>
        <h1 className="mt-5 text-3xl font-semibold leading-tight">Hành trình hàng bạn đã mua</h1>
        <p className="mt-2 text-sm text-blue-100">{view.enterprise.displayName}</p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-white/15 px-3 py-1.5">Hóa đơn {view.order.publicRef}</span>
          <span className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5"><CalendarDays className="h-3.5 w-3.5" />{new Date(view.order.fulfilledAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>
        </div>
        <p className="mt-5 max-w-xl text-sm leading-6 text-blue-100">Mỗi sản phẩm bên dưới gắn với lô hàng cụ thể. Mở hành trình để xem các bước đã được công bố từ nguồn sớm nhất hiện có.</p>
      </header>

      {submitted ? (
        <section className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4" role="status">
          <p className="font-semibold">Đã tiếp nhận phản ánh</p>
          <p className="mt-1 text-sm">Mã tra cứu: <strong>{submitted.code}</strong></p>
          <p className="text-sm">Trạng thái: {submitted.status}</p>
        </section>
      ) : null}

      <section className="mt-7" aria-label="Danh sách sản phẩm theo lô">
        <h2 className="text-xl font-semibold">Sản phẩm theo từng lô</h2>
        <p className="mt-1 text-sm text-slate-500">Chọn từng sản phẩm để xem nguồn và các lần lưu chuyển.</p>
        <ul className="mt-4 space-y-3">
          {view.lines.map((line) => (
            <li key={line.lineKey} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start gap-3"><div className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Package className="h-5 w-5" /></div>
                <div className="min-w-0"><p className="text-lg font-semibold">{line.productName}</p>
                  <p className="mt-1 text-sm text-slate-600">Lô <strong>{line.publicLotCode || "Chưa công bố"}</strong> · {line.quantity} {line.unit}</p></div></div>
              {line.expiresOn ? (
                <p className="mt-3 text-xs text-slate-600">Hạn dùng: {line.expiresOn}</p>
              ) : null}
              {line.safetyStatus !== "normal" && <p className="mt-3 flex items-center gap-1 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"><CircleAlert className="h-4 w-4" />{line.safetyStatus === "recalled" ? "Lô đang được thu hồi" : "Lô cần được kiểm tra thêm"}</p>}
              <details className="group mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3" open={view.lines.length === 1}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-blue-800"><span className="flex items-center gap-2"><Route className="h-4 w-4" /> Xem hành trình lô</span><ChevronDown className="h-4 w-4 transition group-open:rotate-180" /></summary>
                <div className="mt-4 rounded-xl border border-blue-100 bg-white p-4">
                  <h3 className="text-sm font-semibold text-slate-800">Đường đi giữa các doanh nghiệp</h3>
                  {line.custodyRoute.length ? (
                    <ol className="mt-3 flex flex-wrap items-center gap-2" aria-label="Thứ tự doanh nghiệp đã giữ lô">
                      {line.custodyRoute.map((name, index) => (
                        <li key={`${line.lineKey}-${index}`} className="flex items-center gap-2">
                          {index > 0 ? <span aria-hidden="true" className="text-blue-600">→</span> : null}
                          <span className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-950">{name}</span>
                        </li>
                      ))}
                    </ol>
                  ) : <p className="mt-2 text-xs text-slate-600">Chưa xác định được đường đi của lô.</p>}
                  {!line.custodyTrailComplete ? <p className="mt-3 text-xs text-amber-800">Một số chặng trước đó chưa có đủ dữ liệu để đối chiếu.</p> : null}
                </div>
                {line.journey?.steps.length ? <ol className="ml-3 mt-4 border-l-2 border-blue-100 pl-6">
                  {line.journey.steps.map((step, index) => <li key={`${step.type}-${step.occurredAt}-${index}`} className="relative pb-4 last:pb-0">
                    <span className="absolute -left-[1.94rem] top-0 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[9px] font-semibold text-white">{index + 1}</span>
                    <p className="text-sm font-medium">{eventNames[step.type] ?? "Bước truy xuất"}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{new Date(step.occurredAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</p>
                    <p className="mt-1 text-xs text-slate-600">{step.verificationState === "partner_asserted" ? "Thông tin do đối tác cung cấp" : step.verificationState === "confirmed" ? "Có chứng từ xác nhận" : "Chưa đầy đủ"}</p>
                  </li>)}</ol> : <p className="mt-3 text-xs leading-5 text-slate-600">Các sự kiện và chứng từ chi tiết của lô này chưa được công bố.</p>}
                {line.journey?.gaps.length ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Một số bước nguồn còn thiếu hoặc cần xác minh thêm.</p> : null}
              </details>
              <button
                type="button"
                className="mt-4 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  setSelected(line.lineKey);
                  setQty("1");
                  setSubmitted(null);
                  setError("");
                }}
              >
                Báo vấn đề với lô này
              </button>
            </li>
          ))}
        </ul>
      </section>

      {activeLine ? (
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Form báo cáo">
          <h2 className="text-lg font-semibold">Báo cáo: {activeLine.productName}</h2>
          <p className="text-sm text-slate-600">Lô {activeLine.publicLotCode}</p>
          <form className="mt-4 space-y-3" onSubmit={submit}>
            <label className="block text-sm">
              Loại vấn đề
              <select
                className="mt-1 w-full rounded border p-2"
                value={issueType}
                onChange={(event) => setIssueType(event.target.value)}
              >
                {ISSUE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Số lượng gặp vấn đề (tối đa {activeLine.quantity})
              <input
                className="mt-1 w-full rounded border p-2"
                value={qty}
                onChange={(event) => setQty(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Mô tả
              <textarea
                className="mt-1 w-full rounded border p-2"
                rows={4}
                maxLength={1000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Họ tên
              <input
                className="mt-1 w-full rounded border p-2"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Số điện thoại / Email
              <input
                className="mt-1 w-full rounded border p-2"
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Ảnh / video bằng chứng (tối đa 5; ảnh ≤10MB, video ≤30MB)
              <input
                className="mt-1 w-full rounded border p-2"
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4"
                multiple
                onChange={(event) => setFiles(event.target.files)}
              />
            </label>
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
              >
                {busy ? "Đang gửi…" : "Gửi phản ánh"}
              </button>
              <button type="button" className="rounded border px-4 py-2" onClick={() => setSelected(null)}>
                Hủy
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <footer className="mt-10 border-t pt-4 text-xs text-slate-600">
        Trang công khai chỉ hiển thị dữ liệu được phép; không lộ giá, tồn kho hay thông tin khách khác.
        Cập nhật lúc {new Date(view.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.
      </footer>
      </div>
    </main>
  );
}
