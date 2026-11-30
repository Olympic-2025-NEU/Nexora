// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useState, type FormEvent } from "react";

type Line = {
  lineKey: string;
  productName: string;
  publicLotCode: string;
  quantity: string;
  unit: string;
  originSummary: string | null;
  expiresOn: string | null;
  safetyStatus: "normal" | "investigating" | "quarantined" | "recalled";
  batchId: string | null;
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
    <main className="mx-auto min-h-screen max-w-2xl bg-white px-4 py-8 text-slate-900 sm:px-8">
      {recalled ? (
        <div role="alert" className="mb-6 rounded-lg border-2 border-red-600 bg-red-50 p-4">
          <p className="font-semibold text-red-800">Cảnh báo thu hồi</p>
          <p className="mt-1 text-sm text-red-700">
            Một hoặc nhiều lô trên hóa đơn đang bị thu hồi. Vui lòng liên hệ đơn vị bán để được hướng dẫn.
          </p>
        </div>
      ) : null}

      <header className="border-b pb-6">
        <p className="text-sm font-semibold uppercase tracking-widest text-slate-600">
          Truy xuất hóa đơn
        </p>
        <h1 className="mt-2 text-3xl font-bold">{view.enterprise.displayName}</h1>
        <p className="mt-2 text-sm">Mã hóa đơn: <strong>{view.order.publicRef}</strong></p>
        <p className="text-sm">
          Ngày mua:{" "}
          <strong>
            {new Date(view.order.fulfilledAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}
          </strong>
        </p>
      </header>

      {submitted ? (
        <section className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4" role="status">
          <p className="font-semibold">Đã tiếp nhận phản ánh</p>
          <p className="mt-1 text-sm">Mã tra cứu: <strong>{submitted.code}</strong></p>
          <p className="text-sm">Trạng thái: {submitted.status}</p>
        </section>
      ) : null}

      <section className="mt-8" aria-label="Danh sách sản phẩm theo lô">
        <h2 className="text-xl font-semibold">Sản phẩm trên hóa đơn</h2>
        <ul className="mt-4 space-y-3">
          {view.lines.map((line) => (
            <li key={line.lineKey} className="rounded-lg border p-4">
              <p className="font-medium">{line.productName}</p>
              <p className="text-sm text-slate-600">
                Lô: <strong>{line.publicLotCode || "—"}</strong>
                {" · "}
                {line.quantity} {line.unit}
              </p>
              {line.expiresOn ? (
                <p className="text-xs text-slate-600">HSD: {line.expiresOn}</p>
              ) : null}
              {line.originSummary ? (
                <p className="text-xs text-slate-600">Nguồn: {line.originSummary}</p>
              ) : null}
              <p className="mt-1 text-xs">Trạng thái: {line.safetyStatus}</p>
              <button
                type="button"
                className="mt-3 rounded border px-3 py-1.5 text-sm"
                onClick={() => {
                  setSelected(line.lineKey);
                  setQty("1");
                  setSubmitted(null);
                  setError("");
                }}
              >
                Báo cáo vấn đề
              </button>
            </li>
          ))}
        </ul>
      </section>

      {activeLine ? (
        <section className="mt-8 rounded-lg border p-4" aria-label="Form báo cáo">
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
    </main>
  );
}
