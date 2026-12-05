// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Combobox } from "@/app/components/ui/combobox";
import { adminApi } from "@/app/lib/admin-api";

type Queued = {
  messageId: string;
  state: "pending";
  eventCount?: number;
  policyVersion?: number;
};

type BatchOpt = { id: string; localCode: string; productName?: string };
type PartnerOpt = { id: string; code: string; displayName: string; issuerInstanceId: string };
type DocOpt = { id: string; documentNumber: string; documentType: string };

async function result(response: Response): Promise<Queued> {
  const body = (await response.json()) as { data?: Queued; error?: string };
  if (!response.ok || !body.data) throw new Error(body.error ?? `HTTP ${response.status}`);
  return body.data;
}

/** Explicit admin action: policy approval lives in the passport policy panel. */
export function FederationShare() {
  const [admin, setAdmin] = useState(false);
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [partners, setPartners] = useState<PartnerOpt[]>([]);
  const [docs, setDocs] = useState<DocOpt[]>([]);
  const [batchId, setBatchId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [inboxMessageId, setInboxMessageId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    void adminApi("/api/v1/me")
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const body = (await response.json()) as { roles?: string[] };
        const isAdmin = Boolean(body.roles?.includes("administrator"));
        if (cancelled) return;
        setAdmin(isAdmin);
        if (!isAdmin) return;
        const [bRes, pRes, dRes] = await Promise.all([
          adminApi("/api/v1/batches?limit=100"),
          adminApi("/api/v1/partners?limit=100"),
          adminApi("/api/v1/documents?limit=50"),
        ]);
        if (cancelled) return;
        if (bRes.ok) {
          const bj = (await bRes.json()) as { data?: BatchOpt[] };
          setBatches(Array.isArray(bj.data) ? bj.data : []);
        }
        if (pRes.ok) {
          const pj = (await pRes.json()) as { data?: PartnerOpt[] };
          setPartners(Array.isArray(pj.data) ? pj.data : []);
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

  const partnerOptions = useMemo(
    () =>
      partners
        .filter((p) => Boolean(p.issuerInstanceId))
        .map((p) => ({
          value: p.issuerInstanceId,
          label: `${p.code} · ${p.displayName} (${p.issuerInstanceId})`,
        })),
    [partners],
  );

  const docOptions = useMemo(
    () =>
      docs.map((d) => ({
        value: d.id,
        label: `${d.documentNumber} · ${d.documentType}`,
      })),
    [docs],
  );

  if (!admin) return null;

  async function queue(kind: "summary" | "impact", event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const path = kind === "summary" ? "federation-summary" : "downstream-impact";
      const payload =
        kind === "summary"
          ? { recipientInstanceId: recipient.trim() }
          : {
              recipientInstanceId: recipient.trim(),
              sourceDocumentId: documentId.trim(),
              ...(inboxMessageId.trim() ? { sourceInboxMessageId: inboxMessageId.trim() } : {}),
            };
      const queued = await result(
        await adminApi(`/api/v1/lots/${encodeURIComponent(batchId.trim())}/${path}`, {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      );
      setMessage(
        `Đã xếp hàng gửi ${kind === "summary" ? "tóm tắt nguồn gốc" : "thông tin phân phối"} (mã theo dõi: ${queued.messageId})` +
          (queued.eventCount ? ` · ${queued.eventCount} bước` : ""),
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không gửi được.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="mt-8 space-y-4 rounded-lg border border-border bg-card p-5"
      aria-label="Chia sẻ dữ liệu truy xuất cho đối tác"
    >
      <h2 className="text-lg font-semibold">Chia sẻ dữ liệu truy xuất cho đối tác</h2>
      <p className="text-sm text-muted-foreground">
        Dành cho Quản trị viên. Cần phê duyệt chính sách công bố ở mục Passport trước khi gửi.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5 text-sm">
          <span className="font-medium">Lô hàng cần chia sẻ</span>
          <Combobox
            options={batchOptions}
            value={batchId}
            onChange={setBatchId}
            placeholder="Chọn theo mã lô hoặc tên sản phẩm"
          />
        </div>
        <div className="space-y-1.5 text-sm">
          <span className="font-medium">Đối tác nhận</span>
          <Combobox
            options={partnerOptions}
            value={recipient}
            onChange={setRecipient}
            placeholder="Chọn đối tác liên kết"
          />
        </div>
      </div>
      <form
        onSubmit={(event) => {
          void queue("summary", event);
        }}
      >
        <button
          type="submit"
          disabled={busy || !batchId.trim() || !recipient.trim()}
          className="rounded border border-border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          Gửi tóm tắt nguồn gốc
        </button>
      </form>
      <form
        className="space-y-3 border-t border-border pt-4"
        onSubmit={(event) => {
          void queue("impact", event);
        }}
      >
        <div className="space-y-1.5 text-sm">
          <span className="font-medium">Chứng từ bán / chuyển giao đã xác nhận</span>
          <Combobox
            options={docOptions}
            value={documentId}
            onChange={setDocumentId}
            placeholder="Chọn số chứng từ"
          />
        </div>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground">
            Tùy chọn chuyển tiếp nâng cao (Dành cho đơn vị trung gian)
          </summary>
          <label className="mt-2 flex flex-col gap-1 text-sm">
            Mã thông báo đã nhận từ đối tác (nếu chuyển tiếp)
            <input
              className="rounded border p-2"
              value={inboxMessageId}
              onChange={(event) => setInboxMessageId(event.target.value)}
              placeholder="Để trống nếu phát sinh từ đơn bán"
            />
          </label>
        </details>
        <button
          type="submit"
          disabled={busy || !batchId.trim() || !recipient.trim() || !documentId.trim()}
          className="rounded border border-border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          Gửi thông tin phân phối đầu ra
        </button>
      </form>
      {message && (
        <p role="status" className="break-all text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
