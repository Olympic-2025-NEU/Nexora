// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { CircleCheck, CircleAlert, QrCode, RefreshCw } from "lucide-react";
import { adminApi } from "@/app/lib/admin-api";

type Visibility = "private" | "partner" | "public";
type Policy = { organization: Visibility; product: Visibility; batch: Visibility;
  timeline: Visibility; evidence: Visibility };
type Issued = { qrUrl: string; tokenId: string };
type PolicyRead = { policies: { policyVersion: number; state: string;
  organizationVisibility: Visibility; productVisibility: Visibility;
  batchVisibility: Visibility; timelineVisibility: Visibility;
  evidenceVisibility: Visibility }[];
  projection: { state: string } | null };
const defaultPolicy: Policy = { organization: "public", product: "public",
  batch: "public", timeline: "public", evidence: "private" };
const policyLabels: Record<keyof Policy, string> = { organization: "Tên đơn vị",
  product: "Sản phẩm", batch: "Lô hàng", timeline: "Hành trình",
  evidence: "Tài liệu đính kèm" };
const visibilityLabels: Record<Visibility, string> = { private: "Riêng tư",
  partner: "Chỉ đối tác", public: "Công khai" };

async function readResult<T>(response: Response): Promise<T> {
  const body = await response.json() as { data?: T; error?: string };
  if (!response.ok || !body.data) throw new Error(body.error ?? `HTTP ${response.status}`);
  return body.data;
}

export function QrPassport({ initialBatchId }: { initialBatchId: string }) {
  const [role, setRole] = useState("");
  const batchId = initialBatchId;
  const [policyVersion, setPolicyVersion] = useState("v1");
  const [policy, setPolicy] = useState<Policy>(defaultPolicy);
  const [draftVersion, setDraftVersion] = useState<number | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [qrImage, setQrImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [policyState, setPolicyState] = useState("unknown");
  useEffect(() => { void adminApi("/api/v1/me").then(async (response) => {
    if (!response.ok) return;
    const body = await response.json() as { roles?: string[] };
    setRole(body.roles?.includes("administrator") ? "administrator" : "");
  }).catch(() => {}); }, []);
  function applyPolicy(result: PolicyRead) {
    const approved = result.policies.find((row) => row.state === "approved");
    const draft = result.policies.find((row) => row.state === "draft");
    if (approved) setPolicyVersion(`v${approved.policyVersion}`);
    if (draft) setDraftVersion(draft.policyVersion);
    setPolicyState(result.projection?.state ?? (approved ? "pending" : "unpublished"));
  }
  async function loadPolicy() {
    applyPolicy(await readResult<PolicyRead>(await adminApi(
      `/api/v1/lots/${encodeURIComponent(batchId.trim())}/passport-policy`)));
  }
  useEffect(() => { if (role === "administrator" && batchId) {
    let active = true;
    void adminApi(`/api/v1/lots/${encodeURIComponent(batchId.trim())}/passport-policy`)
      .then((response) => readResult<PolicyRead>(response))
      .then((result) => { if (active) applyPolicy(result); })
      .catch(() => { if (active) setPolicyState("unknown"); });
    return () => { active = false; };
  } }, [role, batchId]);

  async function act(job: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await job(); } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không thực hiện được thao tác.");
    } finally { setBusy(false); }
  }
  function update(field: keyof Policy, value: Visibility) {
    setPolicy((current) => ({ ...current, [field]: value }));
  }
  async function createDraft() {
    const result = await readResult<{ policyVersion: number }>(await adminApi(
      `/api/v1/lots/${encodeURIComponent(batchId.trim())}/passport-policy`,
      { method: "POST", body: JSON.stringify(policy) }));
    setDraftVersion(result.policyVersion);
    await loadPolicy();
    setMessage(`Đã tạo bản nháp v${result.policyVersion}. Chỉ người quản trị mới có thể duyệt công bố.`);
  }
  async function approve() {
    if (!draftVersion) return;
    const result = await readResult<{ projectionState: string }>(await adminApi(
      `/api/v1/lots/${encodeURIComponent(batchId.trim())}/passport-policy/approve`,
      { method: "POST", body: JSON.stringify({ version: draftVersion }) }));
    setPolicyVersion(`v${draftVersion}`);
    setDraftVersion(null);
    await loadPolicy();
    setMessage(result.projectionState === "active" ? "Hành trình đã sẵn sàng để phát hành QR." :
      "Đã duyệt công bố. Hành trình đang chờ cập nhật dữ liệu.");
  }
  async function rebuild() {
    const result = await readResult<{ state: string }>(await adminApi(
      `/api/v1/lots/${encodeURIComponent(batchId.trim())}/passport-policy/rebuild`,
      { method: "POST" }));
    await loadPolicy();
    setMessage(result.state === "active" ? "Đã cập nhật hành trình công khai." :
      "Hành trình còn đang chờ đồng bộ. Hãy thử lại sau.");
  }
  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await act(async () => {
      setIssued(null); setQrImage("");
      const result = await readResult<Issued>(await adminApi(
        `/api/v1/lots/${encodeURIComponent(batchId.trim())}/qr`,
        { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ policyVersion: policyVersion.trim() }) }));
      const image = await QRCode.toDataURL(result.qrUrl,
        { errorCorrectionLevel: "M", margin: 4, width: 320 });
      setIssued(result); setQrImage(image);
      setMessage("QR đã phát hành. Hãy tải hoặc in ngay; URL gốc không được lưu để đọc lại.");
    });
  }
  async function revoke() {
    if (!issued) return;
    await act(async () => {
      const response = await adminApi(`/api/v1/lots/${encodeURIComponent(batchId.trim())}/qr/` +
        `${encodeURIComponent(issued.tokenId)}/revoke`,
      { method: "POST", body: JSON.stringify({ reason: "Owner revoked QR" }) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setIssued(null); setQrImage("");
      setMessage("QR đã bị thu hồi; URL cũ trả 404.");
    });
  }
  return <section className="mt-6 space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7" aria-label="Passport và mã QR">
    <div className="flex items-start gap-3"><span className="rounded-xl bg-violet-50 p-2.5 text-violet-700 dark:bg-violet-950 dark:text-violet-200"><QrCode className="h-5 w-5" /></span>
      <div><h2 className="text-xl font-semibold">Mã QR truy xuất cho lô</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">Người mua quét mã để xem hành trình đã được duyệt công bố.</p></div></div>
    {role === "administrator" && <div className={`flex flex-wrap items-center gap-2 rounded-xl px-4 py-3 text-sm ${policyState === "active"
      ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
      : "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100"}`}>
      {policyState === "active" ? <CircleCheck className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}
      <span>{policyState === "active" ? `Sẵn sàng phát hành QR · ${policyVersion}` :
        policyState === "stale" ? "Hành trình cần cập nhật sau khi có dữ liệu mới" :
        policyState === "unpublished" ? "Chưa có chính sách công bố" : "Đang chờ dữ liệu công bố"}</span>
      {policyState === "stale" && <button type="button" disabled={busy} onClick={() => { void act(rebuild); }}
        className="ml-auto inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-1.5 font-medium hover:bg-amber-100 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Cập nhật</button>}
    </div>}
    <form onSubmit={(event) => { void issue(event); }} className="flex flex-wrap items-end gap-3">
      {role !== "administrator" ? <label className="flex flex-col gap-1 text-sm">Phiên bản công bố
        <input className="w-32 rounded-xl border border-border bg-background p-2" required value={policyVersion}
          onChange={(event) => setPolicyVersion(event.target.value)} placeholder="v1" /></label> : null}
      <button className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        disabled={busy || (role === "administrator" && policyState !== "active")} type="submit">Phát hành QR</button>
    </form>
    {role === "administrator" && <details className="rounded-xl border border-border p-4">
      <summary className="cursor-pointer font-medium">Thiết lập thông tin hiển thị cho người mua</summary>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">Chọn phạm vi được phép xem. Hành trình và tên nguồn chỉ xuất hiện khi đã được công bố.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(Object.keys(policy) as (keyof Policy)[]).map((field) => <label key={field}
          className="flex flex-col gap-1 text-sm">{policyLabels[field]}
          <select className="rounded-lg border border-border bg-background p-2" value={policy[field]}
            onChange={(event) => update(field, event.target.value as Visibility)}>
            {(Object.keys(visibilityLabels) as Visibility[]).map((value) => <option key={value} value={value}>{visibilityLabels[value]}</option>)}
          </select></label>)}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Tài liệu chỉ hiện khi đã được kiểm tra và cho phép công bố.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="rounded-lg border border-border px-3 py-2 disabled:opacity-50" disabled={busy || !batchId.trim() || !!draftVersion}
          onClick={() => { void act(createDraft); }} type="button">Tạo bản nháp</button>
        <button className="rounded-lg border border-border px-3 py-2 disabled:opacity-50"
          disabled={busy || !draftVersion} onClick={() => { void act(approve); }} type="button">
          Duyệt công bố v{draftVersion ?? "…"}</button>
      </div>
    </details>}
    {message && <p role="status" className="rounded-xl bg-muted px-4 py-3 text-sm">{message}</p>}
    {issued && qrImage && <div className="qr-print-area w-fit rounded-xl border border-border bg-white p-4 text-black shadow-sm">
      <p className="font-semibold">Nexora · Hộ chiếu lô hàng</p>
      {/* QRCode creates the data URI from the server-issued one-time URL. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="Mã QR Passport" src={qrImage} width={320} height={320} />
      <p className="max-w-80 break-all text-xs">{issued.qrUrl}</p>
      <div className="mt-3 flex flex-wrap gap-2 print:hidden">
        <a className="rounded border px-3 py-2" href={qrImage} download="nexora-passport-qr.png">Tải PNG</a>
        <button className="rounded border px-3 py-2" onClick={() => window.print()}
          type="button">In QR</button>
        <button className="rounded border px-3 py-2" onClick={() => { void revoke(); }}
          type="button" disabled={busy}>Thu hồi QR</button>
      </div>
    </div>}
  </section>;
}
