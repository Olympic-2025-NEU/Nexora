// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Combobox } from "@/app/components/ui/combobox";
import { adminApi } from "@/app/lib/admin-api";
import { isUuid } from "@/app/lib/trace-hub";
import { cn } from "@/app/lib/cn";

type Impact = {
  eventId: string;
  sourceDocumentId: string;
  sourceDocumentNumber?: string;
  sourceLineId: string;
  kind: string;
  quantity: string;
  uomId: string;
  uomCode?: string;
  verificationState: "confirmed" | "partner_asserted" | "local_verified" | string;
  sentQuantity?: string;
  actualQuantity?: string;
  partner?: {
    id?: string;
    issuerInstanceId: string;
    code?: string;
    displayName?: string;
  };
};
type Gap = {
  fromEventId?: string;
  state: string;
  reason: string;
  partnerIssuerInstanceId?: string;
};
type Graph = {
  nodes: {
    eventId: string;
    issuerInstanceId: string;
    verificationState: string;
    syncState?: "cached" | "stale";
  }[];
  impact: Impact[];
  gaps: Gap[];
  asOf: string;
  nextCursor?: string;
  truncated: boolean;
  localProjection: { state: string; pendingEvents: number };
};

type BatchOpt = { id: string; localCode: string; productName?: string };

const labels: Record<string, string> = {
  issue: "Xuất kho",
  transfer: "Chuyển giao",
  receiving: "Nhận hàng",
  sale: "Bán lẻ",
};

function verificationBadge(state: string, stale: boolean) {
  if (stale || state === "stale") {
    return {
      label: "Cần đồng bộ lại",
      cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    };
  }
  if (state === "partner_asserted") {
    return {
      label: "Đối tác cung cấp",
      cls: "bg-sky-500/15 text-sky-800 dark:text-sky-300",
    };
  }
  if (state === "confirmed" || state === "local_verified") {
    return {
      label: "Đã xác thực nội bộ",
      cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
    };
  }
  return { label: state, cls: "bg-muted text-muted-foreground" };
}

function partnerLabel(partner?: Impact["partner"]) {
  if (!partner) return "Nội bộ";
  if (partner.displayName && partner.code) return `${partner.code} · ${partner.displayName}`;
  if (partner.displayName) return partner.displayName;
  if (partner.code) return partner.code;
  return partner.issuerInstanceId;
}

export function ForwardImpact(props: {
  initialBatchId?: string;
  autoLoad?: boolean;
} = {}) {
  const [batchId, setBatchId] = useState(props.initialBatchId ?? "");
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [activeBatch, setActiveBatch] = useState("");
  const [graph, setGraph] = useState<Graph | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const booted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void adminApi("/api/v1/batches?limit=100")
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const body = (await response.json()) as { data?: BatchOpt[] };
        if (!cancelled) setBatches(Array.isArray(body.data) ? body.data : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const batchOptions = useMemo(
    () =>
      batches.map((b) => ({
        value: b.id,
        label: `${b.localCode}${b.productName ? ` · ${b.productName}` : ""}`,
      })),
    [batches],
  );

  const staleByEvent = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const node of graph?.nodes ?? []) {
      if (node.syncState === "stale") map.set(node.eventId, true);
    }
    return map;
  }, [graph]);

  async function load(id: string, cursor?: string) {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ depth: "10", limit: "20" });
      if (cursor) query.set("cursor", cursor);
      const response = await adminApi(
        `/api/v1/lots/${encodeURIComponent(id)}/trace/forward?${query}`,
      );
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const body = (await response.json()) as { data: Graph };
      setGraph((previous) =>
        cursor && previous
          ? {
              ...body.data,
              nodes: [...previous.nodes, ...body.data.nodes],
              impact: [...previous.impact, ...body.data.impact],
              gaps: [
                ...previous.gaps,
                ...body.data.gaps.filter(
                  (gap) => !previous.gaps.some((old) => JSON.stringify(old) === JSON.stringify(gap)),
                ),
              ],
            }
          : body.data,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được dữ liệu phân phối.");
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = batchId.trim();
    if (!isUuid(id)) {
      setError("Vui lòng chọn một lô hợp lệ từ danh sách hoặc công cụ tìm kiếm phía trên.");
      return;
    }
    setActiveBatch(id);
    setGraph(null);
    void load(id);
  }

  useEffect(() => {
    startTransition(() => {
      setBatchId(props.initialBatchId ?? "");
    });
  }, [props.initialBatchId]);

  useEffect(() => {
    if (!props.autoLoad || !props.initialBatchId || booted.current) return;
    if (!isUuid(props.initialBatchId)) return;
    booted.current = true;
    const id = props.initialBatchId;
    startTransition(() => {
      setActiveBatch(id);
      setGraph(null);
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(id);
  }, [props.autoLoad, props.initialBatchId]);

  return (
    <section className="mt-8 space-y-4" aria-label="Truy xuôi và phân phối đầu ra">
      <h2 className="text-xl font-semibold">Phân phối đầu ra (Truy xuôi)</h2>
      <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
        <div className="flex min-w-72 flex-col gap-1.5 text-sm">
          <span className="font-medium">Lô cần tra cứu phân phối</span>
          <Combobox
            options={batchOptions}
            value={batchId}
            onChange={setBatchId}
            placeholder="Chọn theo mã lô hoặc tên sản phẩm"
            aria-label="Lô cần tra cứu phân phối"
          />
        </div>
        <button
          className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          disabled={loading}
          type="submit"
        >
          {loading ? "Đang tải…" : "Xem phân phối đầu ra"}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Không đọc được danh sách phân phối: {error}
        </p>
      )}
      {graph && (
        <>
          <p role="status" className="text-sm">
            Cập nhật lúc {new Date(graph.asOf).toLocaleString("vi-VN")}.
            {graph.localProjection.pendingEvents > 0 &&
              ` Còn ${graph.localProjection.pendingEvents} bước đang đồng bộ.`}
          </p>
          <p className="text-sm text-muted-foreground">
            Số lượng của phiếu xuất, chuyển giao và bán hàng thể hiện các công đoạn nối tiếp nhau
            của cùng dòng hàng (không cộng dồn các công đoạn).
          </p>
          {graph.nodes.some((node) => node.verificationState === "partner_asserted") && (
            <p className="text-sm text-muted-foreground">
              Có dữ liệu do đối tác cung cấp (chưa xác thực chéo từ chứng từ nội bộ).
              {graph.nodes.some((node) => node.syncState === "stale") &&
                " Một số bản tóm tắt từ đối tác đã quá 24 giờ và nên đồng bộ lại."}
            </p>
          )}
          {graph.impact.length ? (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Bước</th>
                    <th className="px-3 py-2.5 font-medium">Số lượng</th>
                    <th className="px-3 py-2.5 font-medium">Đối tác</th>
                    <th className="px-3 py-2.5 font-medium">Trạng thái xác thực</th>
                    <th className="px-3 py-2.5 font-medium">Chứng từ nguồn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {graph.impact.map((row) => {
                    const badge = verificationBadge(
                      row.verificationState,
                      Boolean(staleByEvent.get(row.eventId)),
                    );
                    return (
                      <tr key={`${row.eventId}-${row.sourceLineId}`}>
                        <td className="px-3 py-2.5 font-medium">{labels[row.kind] ?? row.kind}</td>
                        <td className="px-3 py-2.5 tabular-nums">
                          {row.quantity} {row.uomCode ?? row.uomId}
                          {row.kind === "receiving" &&
                            ` (gửi ${row.sentQuantity}, thực nhận ${row.actualQuantity})`}
                        </td>
                        <td className="px-3 py-2.5">{partnerLabel(row.partner)}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={cn(
                              "inline-flex rounded-md px-2 py-0.5 text-xs font-medium",
                              badge.cls,
                            )}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">
                          {row.sourceDocumentNumber ? (
                            <span className="font-medium text-foreground">
                              {row.sourceDocumentNumber}
                            </span>
                          ) : (
                            <span>Không có số chứng từ</span>
                          )}
                          <details className="mt-1">
                            <summary className="cursor-pointer hover:text-foreground">
                              Chi tiết đối soát kỹ thuật
                            </summary>
                            <span className="mt-1 block break-all">
                              Chứng từ: {row.sourceDocumentId} · Dòng: {row.sourceLineId} · Sự kiện:{" "}
                              {row.eventId}
                            </span>
                          </details>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Chưa ghi nhận giao dịch phân phối đầu ra nào cho lô này.
            </p>
          )}
          {graph.gaps.length > 0 && (
            <section className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <h3 className="text-sm font-semibold">Thông tin còn thiếu / đang chờ đối tác</h3>
              <ul className="mt-1 list-inside list-disc text-sm text-muted-foreground">
                {graph.gaps.map((gap, index) => (
                  <li key={`${gap.fromEventId}-${gap.reason}-${index}`}>
                    {gap.reason === "downstream_unreported"
                      ? `Chưa có xác nhận phân phối tiếp theo từ ${gap.partnerIssuerInstanceId ?? "đối tác"}`
                      : gap.reason === "downstream_completeness_unknown"
                        ? "Đã nhận một phần dữ liệu phân phối; chưa thể xác nhận danh sách đầy đủ"
                        : gap.reason === "partner_summary_stale"
                          ? "Dữ liệu từ đối tác đã quá 24 giờ; cần đồng bộ lại"
                          : gap.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {graph.nextCursor && (
            <button
              type="button"
              disabled={loading}
              className="rounded border px-4 py-2 text-sm disabled:opacity-50"
              onClick={() => {
                void load(activeBatch, graph.nextCursor);
              }}
            >
              Tải thêm
            </button>
          )}
        </>
      )}
    </section>
  );
}
