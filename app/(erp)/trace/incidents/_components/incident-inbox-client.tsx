// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/app/lib/admin-api";
import { traceHubHref } from "@/app/lib/trace-hub";

type Row = {
  id: string;
  incidentCode: string;
  batchId: string;
  orderId: string;
  issueType: string;
  affectedQuantity: string;
  status: string;
  reporterName: string;
  createdAt: string;
};

type Detail = Row & {
  description: string;
  reporterContact: string;
  resolutionNote: string | null;
  distinctOrderReports: number;
  thresholdHint: string | null;
  evidences?: { id: string; fileType: string; checksumSha256: string; createdAt: string }[];
};

export function IncidentInboxClient() {
  const [rows, setRows] = useState<Row[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await adminApi("/api/v1/trace/incidents?limit=50");
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const body = await response.json() as { data: Row[] };
      setRows(body.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "LOAD_FAILED");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function openDetail(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await adminApi(`/api/v1/trace/incidents/${id}`);
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const body = await response.json() as { data: Detail };
      setDetail(body.data);
      setNote(body.data.resolutionNote ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "DETAIL_FAILED");
    } finally {
      setBusy(false);
    }
  }

  async function patch(status: "investigating" | "resolved" | "rejected", flags?: {
    quarantineBatch?: boolean;
    recallBatch?: boolean;
  }) {
    if (!detail) return;
    setBusy(true);
    setError("");
    try {
      const response = await adminApi(`/api/v1/trace/incidents/${detail.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status,
          resolutionNote: note,
          quarantineBatch: flags?.quarantineBatch === true,
          recallBatch: flags?.recallBatch === true,
        }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      await openDetail(detail.id);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "UPDATE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 space-y-4">
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/30">
            <tr>
              <th className="p-2">Mã</th>
              <th className="p-2">Loại</th>
              <th className="p-2">Trạng thái</th>
              <th className="p-2">Khách</th>
              <th className="p-2">Thời gian</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b">
                <td className="p-2 font-mono text-xs">{row.incidentCode}</td>
                <td className="p-2">{row.issueType}</td>
                <td className="p-2">{row.status}</td>
                <td className="p-2">{row.reporterName}</td>
                <td className="p-2">{new Date(row.createdAt).toLocaleString("vi-VN")}</td>
                <td className="p-2">
                  <button type="button" className="underline" onClick={() => void openDetail(row.id)}>
                    Chi tiết
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail ? (
        <div className="space-y-3 rounded border p-4">
          <h2 className="text-lg font-semibold">{detail.incidentCode}</h2>
          <p className="text-sm">{detail.description}</p>
          <p className="text-sm text-muted-foreground">
            Liên hệ: {detail.reporterContact} · qty {detail.affectedQuantity}
          </p>
          {detail.evidences && detail.evidences.length > 0 ? (
            <ul className="text-sm text-muted-foreground">
              {detail.evidences.map((item) => (
                <li key={item.id} className="font-mono text-xs">
                  {item.fileType} · {item.checksumSha256.slice(0, 12)}…
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Không có file bằng chứng.</p>
          )}
          {detail.thresholdHint ? (
            <p role="status" className="rounded border border-amber-400 bg-amber-50 p-2 text-sm text-amber-900">
              {detail.thresholdHint} (độc lập: {detail.distinctOrderReports})
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Số hóa đơn độc lập đã báo: {detail.distinctOrderReports}
            </p>
          )}
          <div className="flex flex-wrap gap-3 text-sm">
            <Link className="underline" href={traceHubHref({ batchId: detail.batchId })}>
              Mở Trace lô
            </Link>
            <Link className="underline" href={`/orders/${detail.orderId}`}>
              Mở đơn hàng
            </Link>
          </div>
          <label className="block text-sm">
            Ghi chú xử lý
            <textarea
              className="mt-1 w-full rounded border p-2"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="rounded border px-3 py-1.5"
              onClick={() => void patch("investigating")}>Đang xác minh</button>
            <button type="button" disabled={busy} className="rounded border px-3 py-1.5"
              onClick={() => void patch("resolved")}>Đã xử lý</button>
            <button type="button" disabled={busy} className="rounded border px-3 py-1.5"
              onClick={() => void patch("rejected")}>Từ chối</button>
            <button type="button" disabled={busy} className="rounded border border-amber-600 px-3 py-1.5 text-amber-800"
              onClick={() => void patch("resolved", { quarantineBatch: true })}>
              Quarantine lô
            </button>
            <button type="button" disabled={busy} className="rounded border border-red-600 px-3 py-1.5 text-red-700"
              onClick={() => void patch("resolved", { recallBatch: true })}>
              Recall lô
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
