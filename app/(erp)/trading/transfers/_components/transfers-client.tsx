// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { startTransition, useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/app/lib/admin-api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { NativeSelect } from "@/app/components/ui/native-select";
import { PageHeader } from "@/app/components/ui/page-header";

type Transfer = { id: string; documentNumber: string; status: string; version: number; deliveryState: string;
  linkedIssueId: string; linkedIssueNumber?: string; destinationPartnerId: string;
  destinationPartnerName?: string; recipientInstanceId?: string;
  lines: { id: string; sourceIssueLineId: string; batchId: string; batchLocalCode?: string;
    productId: string; quantity: string; uomId: string; uomName?: string }[];
  businessReceipt: { receivedAt: string; sourceReceivingId: string; sentQuantity: string;
    actualQuantity: string; discrepancyQuantity: string; discrepancyReason: string | null;
    lines: { sourceLineId: string; receiverBatchId: string; sentQuantity: string;
      actualQuantity: string; unit: string }[] } | null;
  announcement: { id: string; messageId: string; status: string; attempts: number; nextAttemptAt: string;
    technicalAckAt: string | null; lastError: string | null } | null };
type Options = { issues: { id: string; documentNumber: string }[];
  partners: { id: string; displayName: string; issuerInstanceId: string }[] };

function transferStatusLabel(status: string): string {
  if (status === "draft") return "Nháp";
  if (status === "confirmed") return "Đã xác nhận";
  if (status === "cancelled") return "Đã hủy";
  if (status === "pending_approval") return "Chờ duyệt";
  if (status === "approved") return "Đã duyệt";
  return status;
}

export function TransfersClient({
  id: idProp,
  creating = false,
  presetIssueId = "",
}: {
  id?: string;
  creating?: boolean;
  presetIssueId?: string;
}) {
  const router = useRouter();
  const routeParams = useParams<{ id?: string }>();
  const searchParams = useSearchParams();
  const id = idProp ?? (typeof routeParams?.id === "string" ? routeParams.id : undefined);
  const resolvedPresetIssueId = presetIssueId || searchParams.get("issueId") || "";
  const [items, setItems] = useState<Transfer[]>([]);
  const [selected, setSelected] = useState<Transfer | null>(null);
  const [options, setOptions] = useState<Options>({ issues: [], partners: [] });
  const [issueId, setIssueId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [issueLines, setIssueLines] = useState<{
    id: string; batchId: string; quantity: string; batchLocalCode?: string;
  }[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const response = await adminApi(id ? `/api/v1/transfers/${id}` : "/api/v1/transfers");
    if (!response.ok) throw new Error("Không tải được chứng từ chuyển đối tác.");
    const body = await response.json();
    if (id) setSelected(body.data as Transfer);
    else setItems(body.data as Transfer[]);
  }, [id]);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void load().catch((err: Error) => setError(err.message)); });
    return () => { cancelled = true; };
  }, [load]);
  useEffect(() => {
    if (!creating && !id) return;
    void adminApi("/api/v1/transfers?options=1").then(async (response) => {
      if (!response.ok) throw new Error("Không tải được phiếu xuất / đối tác đủ điều kiện.");
      setOptions((await response.json()).data as Options);
    }).catch((err: Error) => setError(err.message));
  }, [creating, id]);
  useEffect(() => {
    if (!creating || !resolvedPresetIssueId || !options.issues.some((row) => row.id === resolvedPresetIssueId)) return;
    startTransition(() => { setIssueId(resolvedPresetIssueId); });
  }, [creating, resolvedPresetIssueId, options.issues]);
  useEffect(() => {
    if (!issueId) return;
    void adminApi(`/api/v1/issues/${issueId}`).then(async (response) => {
      if (!response.ok) throw new Error("Không tải được dòng hàng của phiếu xuất.");
      const lines = (await response.json()).data.lines as {
        id: string; batchId: string; quantity: string; batchLocalCode?: string;
      }[];
      setIssueLines(lines);
    }).catch((err: Error) => setError(err.message));
  }, [issueId]);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await adminApi("/api/v1/transfers", { method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ linkedIssueId: issueId, destinationPartnerId: partnerId, note }) });
      if (!response.ok) throw new Error((await response.json()).error ?? "Không tạo được phiếu chuyển đối tác.");
      const transfer = (await response.json()).data as Transfer;
      router.push(`/trading/transfers/${transfer.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi tạo chứng từ."); }
    finally { setBusy(false); }
  }
  async function act(action: "confirm" | "cancel") {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const response = await adminApi(`/api/v1/transfers/${selected.id}/${action}`, { method: "POST",
        headers: { "if-match": String(selected.version), ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}) },
        body: "{}" });
      if (!response.ok) throw new Error((await response.json()).error ?? "Không cập nhật được chứng từ.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi xác nhận."); }
    finally { setBusy(false); }
  }
  async function retryAnnouncement() {
    if (!selected?.announcement || selected.announcement.status !== "dead_letter") return;
    setBusy(true); setError("");
    try {
      const response = await adminApi("/api/v1/admin/retries", { method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ messageId: selected.announcement.id }) });
      if (!response.ok) throw new Error(response.status === 403
        ? "Chỉ quản trị viên được gửi lại message." : "Không gửi lại được message.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Không gửi lại được message."); }
    finally { setBusy(false); }
  }
  const deliveryLabel = (row: Transfer) => row.deliveryState === "received" ? "Đối tác đã nhận đủ" :
    row.deliveryState === "partial" ? "Đối tác nhận thiếu / bằng 0" :
    row.deliveryState === "disputed" ? "Đang tranh chấp" :
    row.announcement?.status === "dead_letter" ? "Gửi thất bại / bị từ chối" :
    row.announcement?.status === "retry_due" ? "Đang chờ thử lại" :
      row.deliveryState === "technical_ack" || row.announcement?.status === "delivered"
        ? "Đã ACK kỹ thuật · chờ nhận hàng" : row.status === "confirmed" ? "Đang chờ gửi" : "Chưa gửi";
  return <section className="w-full space-y-6">
    <PageHeader
      title={selected?.documentNumber ?? (creating ? "Tạo thông báo nhận hàng" : "Thông báo nhận hàng")}
      description="Gửi thông báo cho đối tác sau khi phiếu xuất kho đã được xác nhận."
      actions={<div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" asChild><Link href="/trading/issues">Xuất kho</Link></Button>
        {creating || id ? <Button type="button" variant="outline" asChild><Link href="/trading/transfers">Danh sách thông báo</Link></Button>
          : <Button type="button" asChild><Link href="/trading/transfers/create">Tạo thông báo</Link></Button>}
      </div>}
    />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {creating && <form className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-5" onSubmit={create}>
      <p className="text-sm text-muted-foreground">Chọn phiếu xuất đã xác nhận (mục đích chuyển đối tác) và đối tác nhận. Xác nhận phiếu này sẽ gửi thông báo nhận hàng — chưa bằng đối tác đã nhận đủ hàng.</p>
      <label className="block space-y-1.5 text-sm font-medium">Phiếu xuất đã xác nhận, chưa chuyển
        <NativeSelect required value={issueId} onChange={(event) => setIssueId(event.target.value)}>
          <option value="">Chọn phiếu xuất</option>{options.issues.map((row) =>
            <option key={row.id} value={row.id}>{row.documentNumber}</option>)}
        </NativeSelect></label>
      <label className="block space-y-1.5 text-sm font-medium">Đối tác nhận
        <NativeSelect required value={partnerId} onChange={(event) => setPartnerId(event.target.value)}>
          <option value="">Chọn đối tác</option>{options.partners.map((row) =>
            <option key={row.id} value={row.id}>{row.displayName}</option>)}
        </NativeSelect></label>
      <label className="block space-y-1.5 text-sm font-medium">Ghi chú<Input maxLength={2000} value={note}
        onChange={(event) => setNote(event.target.value)} /></label>
      <p className="text-sm text-muted-foreground">Dòng hàng được sao nguyên từ phiếu xuất và không sửa sau khi tạo.</p>
      <ul className="space-y-1 rounded-lg border border-border bg-muted/20 p-3 text-sm">{issueLines.map((line) =>
        <li key={line.id}>{line.batchLocalCode ?? "Lô"} · {line.quantity}</li>)}</ul>
      <Button type="submit" disabled={busy}>Tạo thông báo</Button>
    </form>}
    {!creating && !id && (items.length ? <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>
          <th className="px-3 py-2.5 font-semibold">Số chứng từ</th><th className="px-3 py-2.5 font-semibold">Trạng thái</th><th className="px-3 py-2.5 font-semibold">Tình trạng nhận</th>
        </tr></thead>
        <tbody>{items.map((row) => <tr key={row.id} className="border-b border-border/70 hover:bg-muted/20">
          <td className="px-3 py-2.5"><Link href={`/trading/transfers/${row.id}`} className="font-medium text-orange-700 hover:underline dark:text-orange-400">{row.documentNumber}</Link></td>
          <td className="px-3 py-2.5">{transferStatusLabel(row.status)}</td><td className="px-3 py-2.5">{deliveryLabel(row)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="rounded-lg border border-dashed border-border bg-card px-6 py-10 text-sm text-muted-foreground">Chưa có thông báo nhận hàng.</p>)}
    {selected && <div className="space-y-4">
      <section className="grid gap-4 rounded-lg border border-border bg-card p-5 text-sm sm:grid-cols-2">
        <div><p className="text-xs text-muted-foreground">Trạng thái</p><p className="mt-1 font-medium">{transferStatusLabel(selected.status)}</p></div>
        <div><p className="text-xs text-muted-foreground">Tình trạng nhận</p><p className="mt-1 font-medium">{deliveryLabel(selected)}</p></div>
        <div><p className="text-xs text-muted-foreground">Phiếu xuất</p>
          <p className="mt-1">
            {selected.linkedIssueNumber
              ? <Link className="font-medium text-orange-700 hover:underline dark:text-orange-400" href={`/trading/issues/${selected.linkedIssueId}`}>{selected.linkedIssueNumber}</Link>
              : "Phiếu xuất đã liên kết"}
          </p>
        </div>
        <div><p className="text-xs text-muted-foreground">Đối tác nhận</p>
          <p className="mt-1">{selected.destinationPartnerName
            ?? options.partners.find((p) => p.id === selected.destinationPartnerId)?.displayName
            ?? "Đối tác đã chọn"}</p>
        </div>
        {selected.announcement?.technicalAckAt && <div><p className="text-xs text-muted-foreground">ACK kỹ thuật</p><p className="mt-1">{selected.announcement.technicalAckAt}</p></div>}
      </section>
      {selected.businessReceipt && <section className="space-y-2 rounded-lg border border-border bg-card p-5 text-sm">
        <h2 className="font-semibold">Xác nhận nhận hàng thực tế</h2>
        <p>Nhận lúc {selected.businessReceipt.receivedAt}</p>
        <p>Đã gửi {selected.businessReceipt.sentQuantity} · thực nhận {selected.businessReceipt.actualQuantity} · chênh {selected.businessReceipt.discrepancyQuantity}</p>
        {selected.businessReceipt.discrepancyReason && <p>Lý do: {selected.businessReceipt.discrepancyReason}</p>}
        <ul className="space-y-1">{selected.businessReceipt.lines.map((line) => <li key={line.sourceLineId}>
          {line.actualQuantity}/{line.sentQuantity} {line.unit}
        </li>)}</ul>
      </section>}
      <section className="space-y-2 rounded-lg border border-border bg-card p-5 text-sm">
        <h2 className="font-semibold">Dòng hàng</h2>
        <ul className="space-y-2">{selected.lines.map((line) => <li key={line.id} className="border-b border-border/70 pb-2 last:border-0" title={line.batchId}>
          {line.batchLocalCode ?? "Lô"} · {line.quantity} {line.uomName ?? ""}
        </li>)}</ul>
      </section>
      <section className="space-y-3 rounded-lg border border-border bg-card p-5 text-sm">
        <h2 className="font-semibold">Thông báo gửi đối tác</h2>
        {selected.announcement ? <>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Trạng thái gửi</dt><dd>{selected.announcement.status}</dd></div>
            <div><dt className="text-muted-foreground">Số lần thử</dt><dd>{selected.announcement.attempts}</dd></div>
            <div><dt className="text-muted-foreground">Lần thử tiếp</dt><dd>{selected.announcement.nextAttemptAt}</dd></div>
            <div className="sm:col-span-2"><dt className="text-muted-foreground">Lỗi gần nhất</dt><dd>{selected.announcement.lastError ?? "—"}</dd></div>
          </dl>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer hover:text-foreground">Chi tiết đối soát kỹ thuật</summary>
            <p className="mt-1 break-all">Message ID: {selected.announcement.messageId}</p>
            {selected.recipientInstanceId && <p className="break-all">Instance nhận: {selected.recipientInstanceId}</p>}
          </details>
        </> : <p className="text-muted-foreground">Chưa gửi thông báo.</p>}
        {selected.announcement?.status === "dead_letter" && <Button type="button" variant="outline" disabled={busy}
          onClick={() => void retryAnnouncement()}>Quản trị viên gửi lại</Button>}
        {selected.status === "draft" && <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void act("confirm")}>Gửi thông báo nhận hàng</Button>
          <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>Huỷ</Button>
        </div>}
      </section>
    </div>}
  </section>;
}
