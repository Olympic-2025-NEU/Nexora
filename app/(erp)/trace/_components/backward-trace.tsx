// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Combobox } from "@/app/components/ui/combobox";
import { adminApi } from "@/app/lib/admin-api";
import { isUuid } from "@/app/lib/trace-hub";
import { cn } from "@/app/lib/cn";

type Node = { eventId: string; issuerInstanceId: string; batchId: string | null;
  originLot: { issuerInstanceId: string; lotId: string }; eventType: string;
  occurredAt: string; recordedAt: string; verificationState: string; depth: number;
  partnerObservedAt?: string; syncState?: "cached" | "stale";
  source: { documentId: string | null; eventId: string; payloadVersion: string } };
type Edge = { fromEventId: string; toEventId?: string;
  missingRef?: { issuerInstanceId: string; eventId: string }; relation: string;
  verificationState: string;
  allocationDetail?: { issueLineId: string; sourceLineId: string; quantity: string }[] };
type Gap = { fromEventId?: string; missingRef?: { issuerInstanceId: string; eventId: string };
  state: string; reason: string };
type Graph = { nodes: Node[]; edges: Edge[]; gaps: Gap[]; asOf: string;
  nextCursor?: string; truncated: boolean;
  localProjection: { state: string; pendingEvents: number } };

type BatchOpt = { id: string; localCode: string; productName?: string };
type DocOpt = { id: string; documentNumber: string; documentType: string };

const eventTypeLabels: Record<string, string> = {
  goods_receipt: "Nhập kho",
  receipt: "Nhập kho",
  goods_issue: "Xuất kho",
  issue: "Xuất kho",
  partner_transfer: "Chuyển giao đối tác",
  transfer: "Chuyển giao đối tác",
  receiving_confirmation: "Xác nhận nhận hàng",
  receiving: "Xác nhận nhận hàng",
  sale_record: "Ghi nhận bán hàng",
  sale: "Bán hàng",
  stocktake: "Kiểm kê kho",
  quality_change: "Cập nhật chất lượng lô",
};

const verificationLabels: Record<string, string> = {
  verified: "Đã xác thực",
  local_verified: "Đã xác thực nội bộ",
  confirmed: "Đã xác thực nội bộ",
  partner_asserted: "Đối tác cung cấp",
  unverified: "Chưa xác thực",
  pending: "Đang chờ xác thực",
  stale: "Cần đồng bộ lại",
};

function verificationBadge(state: string, stale: boolean) {
  const key = stale ? "stale" : state;
  const label = verificationLabels[key] ?? state;
  if (key === "stale") {
    return { label, cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" };
  }
  if (key === "partner_asserted") {
    return { label, cls: "bg-sky-500/15 text-sky-800 dark:text-sky-300" };
  }
  if (key === "verified" || key === "local_verified" || key === "confirmed") {
    return { label, cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" };
  }
  return { label, cls: "bg-muted text-muted-foreground" };
}

const reasons: Record<string, string> = {
  remote_source_unavailable: "Chưa có dữ liệu nguồn đã xác thực từ đối tác",
  local_allocation_unknown: "Chưa có phân bổ lô nhập cụ thể cho phiếu xuất này",
  local_source_unavailable: "Chưa đọc được chứng từ nguồn nội bộ",
  projection_pending: "Hệ thống đang cập nhật thêm dữ liệu truy xuất",
  depth_limit: "Đã tới giới hạn độ sâu tra cứu",
  node_limit: "Đã tới giới hạn hiển thị; hãy lọc thu hẹp theo chứng từ",
  partner_summary_stale: "Dữ liệu từ đối tác đã quá 24 giờ; nên đồng bộ lại",
};

export function BackwardTrace(props: {
  initialBatchId?: string;
  initialDocumentId?: string;
  autoLoad?: boolean;
} = {}) {
  const [batchId, setBatchId] = useState(props.initialBatchId ?? "");
  const [documentId, setDocumentId] = useState(props.initialDocumentId ?? "");
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [docs, setDocs] = useState<DocOpt[]>([]);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [activeQuery, setActiveQuery] = useState<{ batchId: string; documentId: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const booted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      adminApi("/api/v1/batches?limit=100"),
      adminApi("/api/v1/documents?limit=50"),
    ])
      .then(async ([bRes, dRes]) => {
        if (cancelled) return;
        if (bRes.ok) {
          const bj = (await bRes.json()) as { data?: BatchOpt[] };
          setBatches(Array.isArray(bj.data) ? bj.data : []);
        }
        if (dRes.ok) {
          const dj = (await dRes.json()) as { data?: DocOpt[] };
          setDocs(Array.isArray(dj.data) ? dj.data : []);
        }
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

  const docOptions = useMemo(
    () =>
      docs.map((d) => ({
        value: d.id,
        label: `${d.documentNumber} · ${d.documentType}`,
      })),
    [docs],
  );

  async function load(queryInput: { batchId: string; documentId: string }, cursor?: string) {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ depth: "10", limit: "20" });
      if (queryInput.documentId) query.set("documentId", queryInput.documentId);
      if (cursor) query.set("cursor", cursor);
      const response = await adminApi(`/api/v1/lots/${encodeURIComponent(queryInput.batchId)}/trace/backward?${query}`);
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const body = await response.json() as { data: Graph };
      setGraph((previous) => cursor && previous ? {
        ...body.data, nodes: [...previous.nodes, ...body.data.nodes],
        edges: [...previous.edges, ...body.data.edges],
        gaps: [...previous.gaps, ...body.data.gaps.filter((gap) =>
          !previous.gaps.some((existing) => JSON.stringify(existing) === JSON.stringify(gap)))],
      } : body.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được dữ liệu truy xuất.");
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGraph(null);
    const input = { batchId: batchId.trim(), documentId: documentId.trim() };
    if (!isUuid(input.batchId)) {
      setError("Vui lòng chọn một lô hợp lệ từ danh sách hoặc công cụ tìm kiếm phía trên.");
      return;
    }
    if (input.documentId && !isUuid(input.documentId)) {
      setError("Chứng từ lọc không hợp lệ. Hãy chọn lại từ danh sách.");
      return;
    }
    setActiveQuery(input);
    void load(input);
  }

  useEffect(() => {
    startTransition(() => {
      setBatchId(props.initialBatchId ?? "");
      setDocumentId(props.initialDocumentId ?? "");
    });
  }, [props.initialBatchId, props.initialDocumentId]);

  useEffect(() => {
    if (!props.autoLoad || !props.initialBatchId || booted.current) return;
    if (!isUuid(props.initialBatchId)) return;
    booted.current = true;
    const input = {
      batchId: props.initialBatchId,
      documentId: props.initialDocumentId && isUuid(props.initialDocumentId)
        ? props.initialDocumentId : "",
    };
    startTransition(() => { setActiveQuery(input); });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(input);
  }, [props.autoLoad, props.initialBatchId, props.initialDocumentId]);

  return (
    <section className="mt-6 space-y-4" aria-label="Truy ngược nguồn gốc lô">
      <h2 className="text-xl font-semibold">Hành trình nguồn gốc (Truy ngược)</h2>
      <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
        <div className="flex min-w-72 flex-col gap-1.5 text-sm">
          <span className="font-medium">Lô cần truy xuất</span>
          <Combobox
            options={batchOptions}
            value={batchId}
            onChange={setBatchId}
            placeholder="Chọn theo mã lô hoặc tên sản phẩm"
            aria-label="Lô cần truy xuất"
          />
        </div>
        <div className="flex min-w-72 flex-col gap-1.5 text-sm">
          <span className="font-medium">Thu hẹp theo chứng từ (tùy chọn)</span>
          <Combobox
            options={docOptions}
            value={documentId}
            onChange={setDocumentId}
            placeholder="Chọn chứng từ (nếu cần)"
            emptyValue="__none__"
            emptyLabel="Không lọc chứng từ"
            aria-label="Thu hẹp theo chứng từ"
          />
        </div>
        <button
          className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          disabled={loading}
          type="submit"
        >
          {loading ? "Đang tải…" : "Xem nguồn gốc"}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Không tải được dữ liệu truy xuất: {error}
        </p>
      )}
      {graph && (
        <>
          <p role="status" className="text-sm">
            Cập nhật lúc {new Date(graph.asOf).toLocaleString("vi-VN")} ·
            {` ${graph.nodes.length} bước ghi nhận.`}{" "}
            {graph.localProjection.pendingEvents > 0 &&
              `Còn ${graph.localProjection.pendingEvents} bước đang đồng bộ.`}
          </p>
          <p className="text-sm text-muted-foreground">
            Dòng thời gian thể hiện các công đoạn liên quan đến lô hàng và mức độ xác thực từ đối tác.
          </p>
          <ol className="space-y-3">
            {graph.nodes.map((node) => {
              const badge = verificationBadge(
                node.verificationState,
                node.syncState === "stale",
              );
              return (
                <li key={node.eventId} className="rounded-lg border border-border bg-card p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{eventTypeLabels[node.eventType] ?? node.eventType}</strong>
                    <span className="text-xs text-muted-foreground">
                      {new Date(node.occurredAt).toLocaleString("vi-VN")}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Đơn vị phát sinh: {node.issuerInstanceId}
                  </p>
                  <p className="mt-1">
                    <span
                      className={cn(
                        "inline-flex rounded-md px-2 py-0.5 text-xs font-medium",
                        badge.cls,
                      )}
                    >
                      {badge.label}
                    </span>
                  </p>
                  {node.partnerObservedAt && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Đối tác cập nhật lúc: {new Date(node.partnerObservedAt).toLocaleString("vi-VN")}
                    </p>
                  )}
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="cursor-pointer hover:text-foreground">
                      Chi tiết đối soát kỹ thuật
                    </summary>
                    <div className="mt-1 space-y-0.5 break-all pl-2">
                      <p>Chứng từ nguồn: {node.source.documentId ?? "Chưa gắn"}</p>
                      <p>Lô gốc: {node.originLot.issuerInstanceId}/{node.originLot.lotId}</p>
                      <p>Mã sự kiện: {node.eventId} · Nguồn: {node.source.eventId}</p>
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
          {graph.edges.length > 0 && (
            <details className="rounded-lg border border-border bg-card p-3 text-sm">
              <summary className="cursor-pointer font-medium">
                Liên kết đối soát giữa các bước ({graph.edges.length})
              </summary>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-muted-foreground">
                {graph.edges.map((edge, index) => (
                  <li key={`${edge.fromEventId}-${edge.relation}-${index}`} className="break-all">
                    {edge.fromEventId} →{" "}
                    {edge.toEventId ?? `${edge.missingRef?.issuerInstanceId}/${edge.missingRef?.eventId}`}
                    {` (${edge.relation}, ${verificationLabels[edge.verificationState] ?? edge.verificationState})`}
                    {edge.allocationDetail?.map((row) => (
                      <span key={`${row.issueLineId}-${row.sourceLineId}`} className="block pl-4">
                        Dòng xuất {row.issueLineId} ← dòng nguồn {row.sourceLineId}: {row.quantity}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {graph.gaps.length > 0 && (
            <section className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <h3 className="text-sm font-semibold">Thông tin còn thiếu / đang chờ đồng bộ</h3>
              <ul className="mt-1 list-inside list-disc text-sm text-muted-foreground">
                {graph.gaps.map((gap, index) => (
                  <li key={`${gap.fromEventId}-${gap.reason}-${index}`}>
                    {reasons[gap.reason] ?? gap.reason}
                    {gap.missingRef && ` (${gap.missingRef.issuerInstanceId})`}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {graph.nextCursor && activeQuery && (
            <button
              type="button"
              disabled={loading}
              className="rounded border px-4 py-2 text-sm disabled:opacity-50"
              onClick={() => {
                void load(activeQuery, graph.nextCursor);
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
