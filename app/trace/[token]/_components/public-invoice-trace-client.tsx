// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock3,
  Package,
  Route,
  ShieldCheck,
  XCircle,
} from "lucide-react";

type ReportStatus = "submitted" | "investigating" | "resolved" | "rejected";

type Line = {
  lineKey: string;
  productName: string;
  publicLotCode: string;
  quantity: string;
  unit: string;
  originSummary: string | null;
  expiresOn: string | null;
  safetyStatus: "normal" | "investigating" | "quarantined" | "recalled";
  report: { code: string; status: ReportStatus; updatedAt: string } | null;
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

function reportCopy(status: ReportStatus): {
  title: string;
  detail: string;
  className: string;
  Icon: typeof Clock3;
} {
  if (status === "investigating") {
    return {
      title: "Yêu cầu đang được xử lý",
      detail: "Đơn vị bán đã tiếp nhận và đang xác minh phản ánh của bạn.",
      className: "border-amber-200 bg-amber-50 text-amber-950",
      Icon: Clock3,
    };
  }
  if (status === "resolved") {
    return {
      title: "Yêu cầu đã được xử lý",
      detail: "Phản ánh của bạn đã được hoàn tất phía đơn vị bán.",
      className: "border-emerald-200 bg-emerald-50 text-emerald-950",
      Icon: CheckCircle2,
    };
  }
  if (status === "rejected") {
    return {
      title: "Yêu cầu đã được đóng",
      detail: "Đơn vị bán đã xem xét và đóng phản ánh này.",
      className: "border-slate-200 bg-slate-50 text-slate-800",
      Icon: XCircle,
    };
  }
  return {
    title: "Đã tiếp nhận yêu cầu của bạn",
    detail: "Phản ánh đã vào hộp thư xử lý. Trạng thái sẽ cập nhật khi đơn vị bán xử lý.",
    className: "border-sky-200 bg-sky-50 text-sky-950",
    Icon: CheckCircle2,
  };
}

function safetyCopy(status: Line["safetyStatus"]): string | null {
  if (status === "recalled") return "Lô đang được thu hồi";
  if (status === "quarantined") return "Lô đang được cách ly kiểm tra";
  if (status === "investigating") return "Lô đang được kiểm tra thêm";
  return null;
}

export function PublicInvoiceTraceClient(props: { token: string; initial: PortalView }) {
  const [view, setView] = useState(props.initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [issueType, setIssueType] = useState<string>("damaged");
  const [qty, setQty] = useState("1");
  const [description, setDescription] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [flash, setFlash] = useState<{ code: string; status: ReportStatus } | null>(null);

  const recalled = view.lines.some((line) => line.safetyStatus === "recalled");
  const activeLine = view.lines.find((line) => line.lineKey === selected) ?? null;
  const openReports = view.lines.filter((line) =>
    line.report && (line.report.status === "submitted" || line.report.status === "investigating"));

  useEffect(() => {
    if (openReports.length === 0) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const response = await fetch(
            `/api/v1/public/orders/trace/${encodeURIComponent(props.token)}`,
            { cache: "no-store" },
          );
          if (!response.ok) return;
          const body = await response.json() as { data?: PortalView };
          if (!cancelled && body.data) setView(body.data);
        } catch {
          // Keep last known public view if refresh fails.
        }
      })();
    }, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [openReports.length, props.token]);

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
        data?: { incidentCode: string; status: ReportStatus; evidenceCount?: number };
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      const status = body.data!.status;
      setFlash({ code: body.data!.incidentCode, status });
      setSelected(null);
      setFiles(null);
      setDescription("");
      const refreshed = await fetch(
        `/api/v1/public/orders/trace/${encodeURIComponent(props.token)}`,
        { cache: "no-store" },
      );
      if (refreshed.ok) {
        const next = await refreshed.json() as { data?: PortalView };
        if (next.data) setView(next.data);
      }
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
        <div role="alert" className="mb-6 rounded-xl border-2 border-rose-500 bg-rose-50 p-4">
          <p className="font-semibold text-rose-800">Cảnh báo thu hồi</p>
          <p className="mt-1 text-sm text-rose-700">
            Một hoặc nhiều lô trên hóa đơn đang bị thu hồi. Vui lòng liên hệ đơn vị bán để được hướng dẫn.
          </p>
        </div>
      ) : null}

      <header className="relative overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-cyan-50 p-6 shadow-sm sm:p-8">
        <div className="absolute -right-10 -top-14 h-40 w-40 rounded-full bg-sky-300/25 blur-3xl" aria-hidden="true" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">
            <ShieldCheck className="h-4 w-4" /> Nexora · Truy xuất đơn hàng
          </p>
          <h1 className="mt-4 text-3xl font-semibold leading-tight text-slate-900">
            Hành trình hàng bạn đã mua
          </h1>
          <p className="mt-2 text-sm text-slate-600">{view.enterprise.displayName}</p>
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-slate-700">
              Hóa đơn {view.order.publicRef}
            </span>
            <span className="flex items-center gap-1 rounded-full border border-sky-200 bg-white px-3 py-1.5 text-slate-700">
              <CalendarDays className="h-3.5 w-3.5" />
              {new Date(view.order.fulfilledAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
            </span>
          </div>
          <p className="mt-5 max-w-xl text-sm leading-6 text-slate-600">
            Mỗi sản phẩm bên dưới gắn với lô hàng cụ thể. Mở hành trình để xem các bước đã được công bố từ nguồn sớm nhất hiện có.
          </p>
        </div>
      </header>

      {flash ? (
        <section className={`mt-6 rounded-xl border p-4 ${reportCopy(flash.status).className}`} role="status">
          <p className="font-semibold">{reportCopy(flash.status).title}</p>
          <p className="mt-1 text-sm">Mã tra cứu: <strong>{flash.code}</strong></p>
          <p className="mt-1 text-sm">{reportCopy(flash.status).detail}</p>
        </section>
      ) : null}

      <section className="mt-7" aria-label="Danh sách sản phẩm theo lô">
        <h2 className="text-xl font-semibold text-slate-900">Sản phẩm theo từng lô</h2>
        <p className="mt-1 text-sm text-slate-500">Chọn từng sản phẩm để xem nguồn và các lần lưu chuyển.</p>
        <ul className="mt-4 space-y-3">
          {view.lines.map((line) => {
            const report = line.report;
            const reportUi = report ? reportCopy(report.status) : null;
            const safety = safetyCopy(line.safetyStatus);
            const canReport = !report || report.status === "resolved" || report.status === "rejected";
            return (
              <li key={line.lineKey} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-sky-50 p-2.5 text-sky-700">
                    <Package className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-semibold text-slate-900">{line.productName}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Lô <strong>{line.publicLotCode || "Chưa công bố"}</strong> · {line.quantity} {line.unit}
                    </p>
                  </div>
                </div>
                {line.expiresOn ? (
                  <p className="mt-3 text-xs text-slate-600">Hạn dùng: {line.expiresOn}</p>
                ) : null}
                {safety ? (
                  <p className="mt-3 flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                    <CircleAlert className="h-4 w-4" />
                    {safety}
                  </p>
                ) : null}
                {reportUi && report ? (
                  <div className={`mt-3 rounded-lg border px-3 py-2 ${reportUi.className}`}>
                    <p className="flex items-center gap-1.5 text-sm font-semibold">
                      <reportUi.Icon className="h-4 w-4" />
                      {reportUi.title}
                    </p>
                    <p className="mt-1 text-xs">Mã {report.code} · {reportUi.detail}</p>
                  </div>
                ) : null}
                <details className="group mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3" open={view.lines.length === 1}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-sky-800">
                    <span className="flex items-center gap-2">
                      <Route className="h-4 w-4" /> Xem hành trình lô
                    </span>
                    <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                  </summary>
                  <div className="mt-4 rounded-xl border border-sky-100 bg-white p-4">
                    <h3 className="text-sm font-semibold text-slate-800">Đường đi giữa các doanh nghiệp</h3>
                    {line.custodyRoute.length ? (
                      <ol className="mt-3 flex flex-wrap items-center gap-2" aria-label="Thứ tự doanh nghiệp đã giữ lô">
                        {line.custodyRoute.map((nameItem, index) => (
                          <li key={`${line.lineKey}-${index}`} className="flex items-center gap-2">
                            {index > 0 ? <span aria-hidden="true" className="text-sky-600">→</span> : null}
                            <span className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-950">
                              {nameItem}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-2 text-xs text-slate-600">Chưa xác định được đường đi của lô.</p>
                    )}
                    {!line.custodyTrailComplete ? (
                      <p className="mt-3 text-xs text-amber-800">
                        Một số chặng trước đó chưa có đủ dữ liệu để đối chiếu.
                      </p>
                    ) : null}
                  </div>
                  {line.journey?.steps.length ? (
                    <ol className="ml-3 mt-4 border-l-2 border-sky-100 pl-6">
                      {line.journey.steps.map((step, index) => (
                        <li key={`${step.type}-${step.occurredAt}-${index}`} className="relative pb-4 last:pb-0">
                          <span className="absolute -left-[1.94rem] top-0 flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-[9px] font-semibold text-white">
                            {index + 1}
                          </span>
                          <p className="text-sm font-medium">{eventNames[step.type] ?? "Bước truy xuất"}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {new Date(step.occurredAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">
                            {step.verificationState === "partner_asserted"
                              ? "Thông tin do đối tác cung cấp"
                              : step.verificationState === "confirmed"
                                ? "Có chứng từ xác nhận"
                                : "Chưa đầy đủ"}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-3 text-xs leading-5 text-slate-600">
                      Các sự kiện và chứng từ chi tiết của lô này chưa được công bố.
                    </p>
                  )}
                  {line.journey?.gaps.length ? (
                    <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                      Một số bước nguồn còn thiếu hoặc cần xác minh thêm.
                    </p>
                  ) : null}
                </details>
                {canReport ? (
                  <button
                    type="button"
                    className="mt-4 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    onClick={() => {
                      setSelected(line.lineKey);
                      setQty("1");
                      setFlash(null);
                      setError("");
                    }}
                  >
                    Báo vấn đề với lô này
                  </button>
                ) : (
                  <p className="mt-4 text-xs text-slate-500">
                    Bạn đã gửi phản ánh cho lô này. Theo dõi trạng thái ở khung phía trên.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {activeLine ? (
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Form báo cáo">
          <h2 className="text-lg font-semibold text-slate-900">Báo cáo: {activeLine.productName}</h2>
          <p className="text-sm text-slate-600">Lô {activeLine.publicLotCode}</p>
          <form className="mt-4 space-y-3" onSubmit={submit}>
            <label className="block text-sm">
              Loại vấn đề
              <select
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2"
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
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2"
                value={qty}
                onChange={(event) => setQty(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Mô tả
              <textarea
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2"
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
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Số điện thoại / Email
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2"
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              Ảnh / video bằng chứng (tối đa 5; ảnh ≤10MB, video ≤30MB)
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2"
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4"
                multiple
                onChange={(event) => setFiles(event.target.files)}
              />
            </label>
            {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-sky-700 px-4 py-2 text-white hover:bg-sky-800 disabled:opacity-50"
              >
                {busy ? "Đang gửi…" : "Gửi phản ánh"}
              </button>
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-4 py-2"
                onClick={() => setSelected(null)}
              >
                Hủy
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-600">
        Trang công khai chỉ hiển thị dữ liệu được phép; không lộ giá, tồn kho hay thông tin khách khác.
        Cập nhật lúc {new Date(view.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.
      </footer>
      </div>
    </main>
  );
}
