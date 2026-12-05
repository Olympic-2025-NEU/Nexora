// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Clock3, MapPinned, Route } from "lucide-react";
import { adminApi } from "@/app/lib/admin-api";

type Node = { eventId: string; eventType: string; occurredAt: string;
  verificationState: string; issuerInstanceId: string; batchId: string | null; depth: number;
  source: { documentId: string | null } };
type Graph = { nodes: Node[]; edges: { fromEventId: string; toEventId?: string;
  missingRef?: { issuerInstanceId: string }; relation: string }[];
  gaps: { reason: string }[]; nextCursor?: string; truncated: boolean; asOf: string;
  participantNames: Record<string, string>; currentInstanceId: string | null;
  custodyTrail: { issuerInstanceId: string; organizationName: string;
    transferId: string; occurredAt: string }[]; custodyTrailComplete: boolean };
type Lot = { sourceName: string; productName: string; localCode: string;
  supplierLotCode: string | null; receivedAt: string | null };

const eventNames: Record<string, string> = {
  "trading.receipt.confirmed.v1": "Nhập kho",
  "trading.receiving.confirmed.v1": "Nhận hàng từ đối tác",
  "trading.issue.confirmed.v1": "Xuất kho",
  "trading.transfer.confirmed.v1": "Chuyển đến đối tác",
  "trading.sale.recorded.v1": "Đã bán",
  "trading.stocktake.confirmed.v1": "Kiểm kê",
  "transfer.announced.v1": "Đối tác thông báo chuyển hàng",
  "receipt.confirmed.v1": "Đối tác xác nhận nhận hàng",
  "downstream.impact.v1": "Thông tin từ bên nhận",
};
const gapNames: Record<string, string> = {
  remote_source_unavailable: "Chưa nhận được lịch sử từ bên cung ứng trước đó.",
  local_allocation_unknown: "Chưa xác định được phiếu nhập nguồn cho lần xuất này.",
  local_source_unavailable: "Một chứng từ nguồn chưa sẵn sàng để xem.",
  projection_pending: "Lịch sử đang được cập nhật.",
  partner_summary_stale: "Thông tin đối tác cần được đồng bộ lại.",
  depth_limit: "Hành trình còn bước trước đó. Mở công cụ chuyên sâu để xem thêm.",
};

/** Follow the selected receipt's source links, preserving repeated visits to an enterprise. */
function enterpriseRoute(graph: Graph, batchId: string, documentId: string) {
  const receipt = graph.nodes.filter((node) => node.batchId === batchId &&
    node.eventType === "trading.receiving.confirmed.v1" &&
    (!documentId || node.source.documentId === documentId))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
  const start = receipt ?? graph.nodes.filter((node) => node.batchId === batchId &&
    node.verificationState === "local_verified")
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))[0];
  if (!start) return [];
  const byId = new Map(graph.nodes.map((node) => [node.eventId, node]));
  const stops = [{ issuer: start.issuerInstanceId, missing: false }];
  const visited = new Set<string>();
  let current: Node | undefined = start;
  while (current && !visited.has(current.eventId) && visited.size < 30) {
    visited.add(current.eventId);
    const links = graph.edges.filter((edge) => edge.fromEventId === current!.eventId);
    const link = links.find((edge) => edge.relation === "received_from") ??
      links.find((edge) => edge.relation === "derived_from") ?? links[0];
    if (!link) break;
    const parent = link.toEventId ? byId.get(link.toEventId) : undefined;
    const issuer = parent?.issuerInstanceId ?? link.missingRef?.issuerInstanceId;
    if (!issuer) break;
    if (issuer !== stops.at(-1)?.issuer) stops.push({ issuer, missing: !parent });
    if (!parent) break;
    current = parent;
  }
  return stops.reverse();
}

export function LotJourneyClient({
  batchId,
  documentId,
  compact = false,
}: {
  batchId: string;
  documentId: string;
  /** Flatten chrome when embedded in a modal. */
  compact?: boolean;
}) {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [lot, setLot] = useState<Lot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ depth: "10", limit: "100" });
    if (documentId) query.set("documentId", documentId);
    void (async () => {
      setLoading(true); setError(""); setGraph(null);
      try {
        const [graphResponse, lotResponse] = await Promise.all([
          adminApi(`/api/v1/lots/${encodeURIComponent(batchId)}/trace/backward?${query}`),
          adminApi(`/api/v1/trace/lots?batchId=${encodeURIComponent(batchId)}&limit=1`),
        ]);
        const graphBody = await graphResponse.json() as { data?: Graph; error?: string };
        const lotBody = await lotResponse.json() as { data?: { items: Lot[] } };
        if (!graphResponse.ok || !graphBody.data) throw new Error(graphBody.error ?? "Chưa tải được hành trình.");
        if (active) { setGraph(graphBody.data); setLot(lotBody.data?.items[0] ?? null); }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Chưa tải được hành trình."); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [batchId, documentId]);

  async function loadMore() {
    if (!graph?.nextCursor) return;
    setLoadingMore(true); setError("");
    try {
      const query = new URLSearchParams({ depth: "10", limit: "100", cursor: graph.nextCursor });
      if (documentId) query.set("documentId", documentId);
      const response = await adminApi(`/api/v1/lots/${encodeURIComponent(batchId)}/trace/backward?${query}`);
      const body = await response.json() as { data?: Graph; error?: string };
      if (!response.ok || !body.data) throw new Error(body.error ?? "Chưa tải được phần tiếp theo.");
      setGraph((previous) => previous ? { ...previous,
        nodes: [...new Map([...previous.nodes, ...body.data!.nodes].map((node) => [node.eventId, node])).values()],
        edges: [...previous.edges, ...body.data!.edges],
        gaps: [...new Map([...previous.gaps, ...body.data!.gaps].map((gap) => [gap.reason, gap])).values()],
        participantNames: { ...previous.participantNames, ...body.data!.participantNames },
        nextCursor: body.data!.nextCursor, truncated: body.data!.truncated } : body.data!);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa tải được phần tiếp theo."); }
    finally { setLoadingMore(false); }
  }

  const nodes = [...(graph?.nodes ?? [])].sort((a, b) =>
    a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId));
  const carriedHistory = Boolean(graph?.custodyTrail?.length && graph.currentInstanceId);
  const route = graph ? carriedHistory
    ? [...graph.custodyTrail.map((hop) => ({ issuer: hop.issuerInstanceId, missing: false })),
      { issuer: graph.currentInstanceId!, missing: false }]
    : enterpriseRoute(graph, batchId, documentId) : [];
  const linkedIds = new Set(graph?.edges.flatMap((edge) =>
    [edge.fromEventId, ...(edge.toEventId ? [edge.toEventId] : [])]) ?? []);

  return <section
    id="hanh-trinh-lo"
    className={
      compact
        ? "space-y-4"
        : "mt-6 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7"
    }
    aria-label="Hành trình lô hàng"
  >
    {compact ? null : (
    <div className="flex items-start gap-3"><div className="rounded-xl bg-blue-50 p-2.5 text-blue-700 dark:bg-blue-950 dark:text-blue-200"><Route className="h-5 w-5" /></div>
      <div><h2 className="text-xl font-semibold">Hành trình của lô</h2>
        <p className="mt-1 text-sm text-muted-foreground">Sắp xếp từ nguồn sớm nhất đã ghi nhận đến các bước tiếp theo.</p></div></div>
    )}
    {lot && <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50/80 p-4 dark:border-sky-900 dark:bg-sky-950/30">
      <p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-200">Nguồn nhập của lô tại đơn vị này</p>
      <p className="mt-1 font-semibold text-foreground">{lot.sourceName}</p>
      <p className="mt-1 text-sm text-muted-foreground">{lot.productName} · lô {lot.localCode}
        {lot.supplierLotCode ? ` · mã lô phía nguồn ${lot.supplierLotCode}` : ""}</p>
    </div>}
    {loading && <p role="status" className="mt-6 text-sm text-muted-foreground">Đang ghép các bước hành trình…</p>}
    {error && <p role="alert" className="mt-6 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}
    {graph && <>
      <div className="mt-6 rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 dark:border-sky-900 dark:bg-sky-950/20">
        <h3 className="font-semibold text-foreground">Đường đi giữa các doanh nghiệp</h3>
        {route.length ? <>
          <ol className="mt-3 flex flex-wrap items-center gap-2" aria-label="Thứ tự doanh nghiệp đã giữ lô">
            {route.map((stop, index) => <li key={`${stop.issuer}-${index}`} className="flex items-center gap-2">
              {index > 0 && <span aria-hidden="true" className="text-sky-600 dark:text-sky-400">→</span>}
              <span className={`rounded-lg border px-3 py-2 text-sm font-medium ${stop.missing
                ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
                : "border-sky-200 bg-background text-foreground dark:border-sky-800"}`}>
                {graph.participantNames[stop.issuer] ?? "Đơn vị chưa rõ tên"}
                {stop.missing ? " · chờ đối chiếu" : ""}
              </span>
            </li>)}
          </ol>
          {route.some((stop) => stop.missing) && <p className="mt-3 text-xs text-amber-800 dark:text-amber-200">
            Chặng đầu được khai báo trong thông báo của đối tác; liên kết chứng từ nguồn đang chờ đồng bộ.
          </p>}
          {carriedHistory && <p className="mt-3 text-xs text-muted-foreground">
            Lịch sử các lần chuyển hàng được doanh nghiệp gửi kèm theo đúng lô này.
            {!graph.custodyTrailComplete && " Một số chặng cũ chưa có dữ liệu để đối chiếu."}
          </p>}
        </> : <p className="mt-2 text-sm text-muted-foreground">Chưa có dữ liệu đường đi cho lô đang xem.</p>}
      </div>
      <h3 className="mt-7 font-semibold text-foreground">Chi tiết các sự kiện truy xuất</h3>
      <ol className="relative mt-6 ml-3 border-l-2 border-sky-200 pl-7 dark:border-sky-900">
        {nodes.map((node, index) => <li key={node.eventId} className="relative pb-7 last:pb-0">
          <span className="absolute -left-[2.32rem] top-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-sky-300 bg-card text-[10px] font-semibold text-sky-700 dark:border-sky-700 dark:text-sky-200">{index + 1}</span>
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-semibold text-foreground">{eventNames[node.eventType] ?? "Bước truy xuất"}</p>
              <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${node.verificationState === "local_verified"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}>
                {node.verificationState === "local_verified" ? "Chứng từ tại đơn vị" : "Thông tin từ đối tác"}</span>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground"><Clock3 className="h-4 w-4" aria-hidden="true" />
              {new Date(node.occurredAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><MapPinned className="h-4 w-4" aria-hidden="true" />
              {graph.participantNames[node.issuerInstanceId] ?? "Đơn vị chưa rõ tên"}</p>
            <p className="mt-2 text-xs text-muted-foreground">{linkedIds.has(node.eventId)
              ? "Có liên kết truy xuất tới bước nguồn" : "Bước trong lịch sử lô; chưa xác nhận liên kết trực tiếp"}</p>
            {node.source.documentId && <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Mã chứng từ kỹ thuật</summary>
              <span className="break-all">{node.source.documentId}</span></details>}
          </div>
        </li>)}
      </ol>
      {graph.nextCursor && <button type="button" onClick={() => { void loadMore(); }} disabled={loadingMore}
        className="mt-5 w-full rounded-xl border border-border py-2.5 text-sm font-medium hover:bg-muted disabled:opacity-50">
        {loadingMore ? "Đang tải…" : "Xem thêm bước trong hành trình"}</button>}
      {graph.nextCursor && <p className="mt-2 text-xs text-muted-foreground">Hành trình còn các bước chưa tải. Mở tiếp để xem đầy đủ phạm vi dữ liệu hiện có.</p>}
      {!nodes.length && <p className="mt-5 rounded-xl bg-muted p-4 text-sm">Chưa có sự kiện truy xuất đã ghi nhận cho lô này.</p>}
      {graph.gaps.length > 0 && <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
        <p className="flex items-center gap-2 font-semibold"><CircleAlert className="h-4 w-4" /> Thông tin còn thiếu</p>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm">{graph.gaps.map((gap, index) =>
          <li key={`${gap.reason}-${index}`}>{gapNames[gap.reason] ?? "Một phần hành trình chưa được xác minh."}</li>)}</ul>
      </div>}
      {!graph.gaps.length && nodes.length > 0 && <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><CircleCheck className="h-4 w-4 text-emerald-600" />
        Không có khoảng thiếu được phát hiện trong phạm vi dữ liệu hiện có.</p>}
      <p className="mt-4 text-xs text-muted-foreground">Cập nhật lúc {new Date(graph.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}. Lịch sử từ đối tác có thể được bổ sung sau.</p>
    </>}
  </section>;
}
