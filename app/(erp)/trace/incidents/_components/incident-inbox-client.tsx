// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { PageHeader } from "@/app/components/ui/page-header";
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

const ISSUE_LABELS: Record<string, string> = {
  damaged: "Hư hỏng / biến chất",
  expired: "Hết hạn / cận date",
  packaging_quantity: "Bao bì / thiếu hàng",
  counterfeit_suspect: "Nghi ngờ tem / hàng giả",
  other: "Khác",
};

const STATUS_META: Record<string, { label: string; publicHint: string; className: string }> = {
  submitted: {
    label: "Mới tiếp nhận",
    publicHint: "Khách sẽ thấy: Đã tiếp nhận yêu cầu",
    className: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200",
  },
  investigating: {
    label: "Đang xử lý",
    publicHint: "Khách sẽ thấy: Yêu cầu đang được xử lý",
    className: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  },
  resolved: {
    label: "Đã xử lý",
    publicHint: "Khách sẽ thấy: Yêu cầu đã được xử lý",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  },
  rejected: {
    label: "Từ chối",
    publicHint: "Khách sẽ thấy: Yêu cầu đã được đóng",
    className: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
  },
};

function statusMeta(status: string) {
  return STATUS_META[status] ?? {
    label: status,
    publicHint: "",
    className: "border-border bg-muted text-foreground",
  };
}

function issueLabel(type: string) {
  return ISSUE_LABELS[type] ?? type;
}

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

  const current = detail ? statusMeta(detail.status) : null;

  return (
    <section className="space-y-5">
      <PageHeader
        title="Sự cố khách hàng"
        description="Phản ánh từ QR hóa đơn công khai. Cập nhật trạng thái sẽ hiện trên trang `/trace/{token}` của khách."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={busy}>
            <RefreshCw className="h-4 w-4" />
            Làm mới
          </Button>
        }
      />

      {error ? (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border/80 bg-card">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-medium">Mã</th>
              <th className="px-3 py-2.5 font-medium">Loại</th>
              <th className="px-3 py-2.5 font-medium">Trạng thái</th>
              <th className="px-3 py-2.5 font-medium">Khách</th>
              <th className="px-3 py-2.5 font-medium">Thời gian</th>
              <th className="px-3 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  Chưa có phản ánh từ QR hóa đơn.
                </td>
              </tr>
            ) : rows.map((row) => {
              const meta = statusMeta(row.status);
              const selected = detail?.id === row.id;
              return (
                <tr
                  key={row.id}
                  className={`border-b border-border/70 last:border-0 ${selected ? "bg-sky-50/70 dark:bg-sky-950/30" : ""}`}
                >
                  <td className="px-3 py-2.5 font-mono text-xs">{row.incidentCode}</td>
                  <td className="px-3 py-2.5">{issueLabel(row.issueType)}</td>
                  <td className="px-3 py-2.5">
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.className}`}>
                      {meta.label}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">{row.reporterName}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {new Date(row.createdAt).toLocaleString("vi-VN")}
                  </td>
                  <td className="px-3 py-2.5">
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void openDetail(row.id)}>
                      Chi tiết
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {detail && current ? (
        <div className="space-y-4 rounded-xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-foreground">{detail.incidentCode}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {issueLabel(detail.issueType)} · SL ảnh hưởng {detail.affectedQuantity}
              </p>
            </div>
            <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${current.className}`}>
              {current.label}
            </span>
          </div>

          <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
            {current.publicHint}. Trang QR công khai cập nhật khi khách mở lại / làm mới.
          </p>

          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-sm text-foreground whitespace-pre-wrap">{detail.description}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {detail.reporterName} · {detail.reporterContact}
            </p>
          </div>

          {detail.evidences && detail.evidences.length > 0 ? (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {detail.evidences.map((item) => (
                <li key={item.id} className="font-mono text-xs">
                  {item.fileType} · {item.checksumSha256.slice(0, 12)}…
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <FileWarning className="h-4 w-4" />
              Không có file bằng chứng.
            </p>
          )}

          {detail.thresholdHint ? (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{detail.thresholdHint} (hóa đơn độc lập: {detail.distinctOrderReports})</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Số hóa đơn độc lập đã báo: {detail.distinctOrderReports}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link href={traceHubHref({ batchId: detail.batchId })}>
                Mở Trace lô
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button type="button" variant="outline" size="sm" asChild>
              <Link href={`/orders/${detail.orderId}`}>
                Mở đơn hàng
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>

          <label className="block text-sm font-medium text-foreground">
            Ghi chú xử lý (nội bộ)
            <textarea
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ghi chú chỉ lưu nội bộ, không hiện cho khách trên QR."
            />
          </label>

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cập nhật trạng thái</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy || detail.status === "investigating"}
                onClick={() => void patch("investigating")}
              >
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Đang xử lý
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy || detail.status === "resolved"}
                onClick={() => void patch("resolved")}
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Đã xử lý
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy || detail.status === "rejected"}
                onClick={() => void patch("rejected")}
              >
                <XCircle className="h-4 w-4 text-slate-500" />
                Từ chối
              </Button>
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Hành động an toàn lô (đóng sự cố + đổi QC)
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="border-amber-300 text-amber-900 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-200"
                onClick={() => void patch("resolved", { quarantineBatch: true })}
              >
                <ShieldAlert className="h-4 w-4" />
                Quarantine lô
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="border-rose-300 text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-200"
                onClick={() => void patch("resolved", { recallBatch: true })}
              >
                <ShieldAlert className="h-4 w-4" />
                Recall lô
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
