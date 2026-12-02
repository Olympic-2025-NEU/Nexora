// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { adminApi } from "@/app/lib/admin-api";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { NativeSelect } from "@/app/components/ui/native-select";
import { PageHeader } from "@/app/components/ui/page-header";

type Lot = {
  sourceLineId: string;
  quantity: string;
  unit: "EA" | "KG" | "L";
  product: { productId: string };
  senderBatch: { batchId: string };
};
type Message = {
  messageId: string;
  issuerInstanceId: string;
  sourceDocument: { id: string; documentNumber?: string };
  lots: Lot[];
  receivingStatus?: string;
};
type BatchOption = { id: string; localCode: string; productVariantId: string };
type Receiving = {
  id: string;
  documentNumber: string;
  status: string;
  version: number;
  inboundMessageId: string;
  sourceIssuerInstanceId: string;
  sourceTransferId: string;
  sentQuantity: string;
  actualQuantity: string;
  discrepancyQuantity: string;
  discrepancyReason: string | null;
  events: {
    internal: { eventType: string; status: string } | null;
    reply: { eventType: string; status: string; attempts: number; messageId: string } | null;
  };
  lines: {
    id: string;
    sourceLineId: string;
    batchId: string;
    warehouseId: string;
    productId: string;
    sentQuantity: string;
    actualQuantity: string;
  }[];
};
type Entry = {
  sourceLineId: string;
  actualQuantity: string;
  localBatchId: string;
  warehouseId: string;
  unit: Lot["unit"];
};
type Options = {
  source: string;
  messages: Message[];
  warehouses: { id: string; name: string }[];
};

function statusLabel(status: string): string {
  if (status === "draft") return "Nháp";
  if (status === "confirmed") return "Đã xác nhận";
  if (status === "cancelled") return "Đã hủy";
  if (status === "pending_receipt") return "Chờ nhận";
  return status;
}

function messageLabel(item: Message): string {
  const doc = item.sourceDocument.documentNumber ?? "Phiếu chuyển giao";
  return `${item.issuerInstanceId} · ${doc} · ${statusLabel(item.receivingStatus ?? "pending_receipt")}`;
}

export function ReceivingsClient({ id, creating = false }: { id?: string; creating?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<Receiving[]>([]);
  const [selected, setSelected] = useState<Receiving | null>(null);
  const [options, setOptions] = useState<Options>({
    source: "verified_inbox_or_seeded_fixture",
    messages: [],
    warehouses: [],
  });
  const [messageId, setMessageId] = useState("");
  const [batches, setBatches] = useState<Record<string, BatchOption[]>>({});
  const [products, setProducts] = useState<Record<string, string>>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const message = options.messages.find((item) => item.messageId === messageId);
  const differs =
    message?.lots.some((lot) => {
      const row = entries.find((entry) => entry.sourceLineId === lot.sourceLineId);
      return row?.actualQuantity !== "" && Number(row?.actualQuantity) !== Number(lot.quantity);
    }) ?? false;
  const sentTotal = message?.lots.reduce((sum, lot) => sum + Number(lot.quantity), 0) ?? 0;
  const actualTotal = entries.reduce((sum, row) => sum + Number(row.actualQuantity || 0), 0);

  const productIdsNeeded = useMemo(() => {
    const ids = new Set<string>();
    for (const msg of options.messages) {
      for (const lot of msg.lots) ids.add(lot.product.productId);
    }
    for (const line of selected?.lines ?? []) ids.add(line.productId);
    return [...ids];
  }, [options.messages, selected]);

  const load = useCallback(async () => {
    const response = await adminApi(id ? `/api/v1/receivings/${id}` : "/api/v1/receivings");
    if (!response.ok) throw new Error("Không tải được phiếu nhận hàng.");
    const body = await response.json();
    if (id) {
      const received = body.data as Receiving;
      setSelected(received);
      setMessageId(received.inboundMessageId);
      setReason(received.discrepancyReason ?? "");
      setEntries(
        received.lines.map((line) => ({
          sourceLineId: line.sourceLineId,
          actualQuantity: line.actualQuantity,
          localBatchId: line.batchId,
          warehouseId: line.warehouseId,
          unit: "EA",
        })),
      );
    } else {
      setItems(body.data as Receiving[]);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load().catch((err: Error) => setError(err.message));
    });
    return () => {
      active = false;
    };
  }, [load]);

  useEffect(() => {
    void adminApi("/api/v1/receivings?options=1")
      .then(async (response) => {
        if (!response.ok) throw new Error("Không tải được thông báo nhận hàng.");
        setOptions((await response.json()).data as Options);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!messageId) return;
    let active = true;
    void adminApi(`/api/v1/receivings?batchesFor=${encodeURIComponent(messageId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Không tải được lô theo nguồn gốc.");
        const rows = (await response.json()).data as {
          sourceLineId: string;
          batches: BatchOption[];
        }[];
        if (active) setBatches(Object.fromEntries(rows.map((row) => [row.sourceLineId, row.batches])));
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [messageId]);

  useEffect(() => {
    if (!productIdsNeeded.length) return;
    let cancelled = false;
    void adminApi("/api/v1/products?limit=100")
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const body = (await response.json()) as { data?: { id: string; name: string }[] };
        const map: Record<string, string> = {};
        for (const product of body.data ?? []) map[product.id] = product.name;
        if (!cancelled) setProducts(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [productIdsNeeded]);

  function selectMessage(value: string) {
    setMessageId(value);
    setReason("");
    setBatches({});
    setEntries(
      (options.messages.find((row) => row.messageId === value)?.lots ?? []).map((lot) => ({
        sourceLineId: lot.sourceLineId,
        actualQuantity: "",
        localBatchId: "",
        warehouseId: "",
        unit: lot.unit,
      })),
    );
  }

  function change(sourceLineId: string, field: keyof Entry, value: string) {
    setEntries((current) =>
      current.map((row) => (row.sourceLineId === sourceLineId ? { ...row, [field]: value } : row)),
    );
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await adminApi("/api/v1/receivings", {
        method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({
          inboundMessageId: messageId,
          actualLines: entries,
          ...(reason.trim() ? { discrepancyReason: reason.trim() } : {}),
        }),
      });
      if (!response.ok) throw new Error((await response.json()).error ?? "Không tạo được phiếu nhận.");
      const created = (await response.json()).data as Receiving;
      router.push(`/trading/receivings/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tạo phiếu nhận.");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "update" | "confirm" | "cancel") {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const response = await adminApi(
        `/api/v1/receivings/${selected.id}${action === "update" ? "" : `/${action}`}`,
        {
          method: action === "update" ? "PATCH" : "POST",
          headers: {
            "if-match": String(selected.version),
            ...(action === "confirm" ? { "idempotency-key": crypto.randomUUID() } : {}),
          },
          body: JSON.stringify(
            action === "update"
              ? {
                  actualLines: entries.map(
                    ({ sourceLineId, actualQuantity, localBatchId, warehouseId }) => ({
                      sourceLineId,
                      actualQuantity,
                      localBatchId,
                      warehouseId,
                    }),
                  ),
                  discrepancyReason: reason,
                }
              : {},
          ),
        },
      );
      if (!response.ok) {
        throw new Error((await response.json()).error ?? "Không cập nhật được phiếu nhận.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi cập nhật phiếu nhận.");
    } finally {
      setBusy(false);
    }
  }

  function lineEditor(row: Entry, lot: Lot) {
    const productName = products[lot.product.productId] ?? "Sản phẩm";
    const batchOptions = batches[row.sourceLineId] ?? [];
    return (
      <fieldset
        key={row.sourceLineId}
        className="space-y-3 rounded-lg border border-border bg-muted/20 p-4"
      >
        <legend className="px-1 text-sm font-semibold">{productName}</legend>
        <p className="text-sm text-muted-foreground">
          Gửi <strong className="text-foreground">{lot.quantity} {lot.unit}</strong>
        </p>
        <label className="block space-y-1.5 text-sm font-medium">
          Thực nhận ({lot.unit})
          <Input
            required
            type="number"
            min="0"
            max={lot.quantity}
            step={lot.unit === "EA" ? "1" : "0.001"}
            value={row.actualQuantity}
            onChange={(event) => change(row.sourceLineId, "actualQuantity", event.target.value)}
          />
        </label>
        {creating && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => change(row.sourceLineId, "actualQuantity", lot.quantity)}
          >
            Điền bằng số gửi
          </Button>
        )}
        <p className="text-sm text-muted-foreground">
          Chênh lệch:{" "}
          {row.actualQuantity === ""
            ? "chưa đếm"
            : (Number(lot.quantity) - Number(row.actualQuantity)).toFixed(3)}
        </p>
        <label className="block space-y-1.5 text-sm font-medium">
          Lô nội bộ
          <NativeSelect
            required
            value={row.localBatchId}
            onChange={(event) => change(row.sourceLineId, "localBatchId", event.target.value)}
          >
            <option value="">Chọn lô</option>
            {batchOptions.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.localCode}
              </option>
            ))}
            {!creating &&
              row.localBatchId &&
              !batchOptions.some((batch) => batch.id === row.localBatchId) && (
                <option value={row.localBatchId} title={row.localBatchId}>
                  Lô đã gắn
                </option>
              )}
          </NativeSelect>
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          Kho nhận
          <NativeSelect
            required
            value={row.warehouseId}
            onChange={(event) => change(row.sourceLineId, "warehouseId", event.target.value)}
          >
            <option value="">Chọn kho</option>
            {options.warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      </fieldset>
    );
  }

  const pendingMessages = options.messages.filter(
    (row) => row.receivingStatus === "pending_receipt",
  );

  return (
    <section className="w-full space-y-6">
      <PageHeader
        title={
          selected?.documentNumber ??
          (creating ? "Tạo phiếu nhận hàng" : "Xác nhận nhận hàng đối tác")
        }
        description="Đối chiếu số lượng gửi từ đối tác và ghi nhận thực nhận vào kho nội bộ."
        actions={
          creating || id ? (
            <Button type="button" variant="outline" asChild>
              <Link href="/trading/receivings">Danh sách nhận hàng</Link>
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" asChild>
                <Link href="/trading/transfers">Chuyển giao</Link>
              </Button>
              <Button type="button" asChild>
                <Link href="/trading/receivings/create">Tạo phiếu nhận</Link>
              </Button>
            </div>
          )
        }
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {creating && (
        <form className="max-w-3xl space-y-4 rounded-lg border border-border bg-card p-5" onSubmit={create}>
          <p className="text-sm text-muted-foreground">
            Chỉ xác nhận phiếu mới tăng tồn. Chọn thông báo đã xác thực từ hộp thư liên doanh.
          </p>
          <label className="block space-y-1.5 text-sm font-medium">
            Thông báo hàng đến
            <NativeSelect
              required
              value={messageId}
              onChange={(event) => selectMessage(event.target.value)}
            >
              <option value="">Chọn thông báo</option>
              {options.messages.map((item) => (
                <option key={item.messageId} value={item.messageId} title={item.messageId}>
                  {messageLabel(item)}
                </option>
              ))}
            </NativeSelect>
          </label>
          {message?.lots.map((lot) => {
            const row = entries.find((entry) => entry.sourceLineId === lot.sourceLineId);
            return row ? lineEditor(row, lot) : null;
          })}
          {message && (
            <>
              <p className="text-sm">
                Gửi {sentTotal} · Thực nhận {actualTotal} · Chênh {sentTotal - actualTotal}
              </p>
              {differs && (
                <label className="block space-y-1.5 text-sm font-medium">
                  Lý do chênh lệch
                  <textarea
                    className="min-h-24 w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    required
                    maxLength={1000}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
              )}
              <Button
                type="submit"
                disabled={busy || entries.some((row) => row.actualQuantity === "")}
              >
                Tạo bản nháp
              </Button>
            </>
          )}
        </form>
      )}

      {!creating && !id && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Thông báo chờ nhận</h2>
          {pendingMessages.length ? (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Đối tác gửi</th>
                    <th className="px-3 py-2.5 font-semibold">Chứng từ nguồn</th>
                    <th className="px-3 py-2.5 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingMessages.map((row) => (
                    <tr key={row.messageId} className="border-b border-border/70">
                      <td className="px-3 py-2.5">{row.issuerInstanceId}</td>
                      <td className="px-3 py-2.5" title={row.sourceDocument.id}>
                        {row.sourceDocument.documentNumber ?? "Phiếu chuyển giao"}
                      </td>
                      <td className="px-3 py-2.5">{statusLabel(row.receivingStatus ?? "pending_receipt")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border bg-card px-6 py-8 text-sm text-muted-foreground">
              Không có thông báo đang chờ nhận.
            </p>
          )}
        </section>
      )}

      {!creating && !id && (
        items.length ? (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Số phiếu</th>
                  <th className="px-3 py-2.5 font-semibold">Trạng thái</th>
                  <th className="px-3 py-2.5 font-semibold">Đối tác</th>
                  <th className="px-3 py-2.5 font-semibold">Gửi / Thực nhận</th>
                  <th className="px-3 py-2.5 font-semibold">Chênh lệch</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id} className="border-b border-border/70 hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <Link
                        className="font-medium text-orange-700 hover:underline dark:text-orange-400"
                        href={`/trading/receivings/${row.id}`}
                      >
                        {row.documentNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">{statusLabel(row.status)}</td>
                    <td className="px-3 py-2.5">{row.sourceIssuerInstanceId}</td>
                    <td className="px-3 py-2.5">
                      {row.sentQuantity} / {row.actualQuantity}
                    </td>
                    <td className="px-3 py-2.5">{row.discrepancyQuantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-card px-6 py-10 text-sm text-muted-foreground">
            Chưa có phiếu nhận hàng.
          </p>
        )
      )}

      {selected && (
        <section className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-5 text-sm">
            <p>
              <span className="text-muted-foreground">Trạng thái: </span>
              <strong>{statusLabel(selected.status)}</strong>
            </p>
            <p className="mt-1">
              Gửi {selected.sentQuantity} · Thực nhận {selected.actualQuantity} · Chênh{" "}
              {selected.discrepancyQuantity}
            </p>
            <details className="mt-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer hover:text-foreground">
                Chi tiết đối soát kỹ thuật
              </summary>
              <div className="mt-1 space-y-0.5 break-all pl-2">
                <p>Đối tác: {selected.sourceIssuerInstanceId}</p>
                <p>Phiếu chuyển nguồn: {selected.sourceTransferId}</p>
                <p>Thông báo đến: {selected.inboundMessageId}</p>
                <p>Phiếu nhận: {selected.id}</p>
              </div>
            </details>
          </div>

          {selected.status === "draft" ? (
            <form
              className="max-w-3xl space-y-4 rounded-lg border border-border bg-card p-5"
              onSubmit={(event) => {
                event.preventDefault();
                void act("update");
              }}
            >
              {selected.lines.map((line) => {
                const row = entries.find((entry) => entry.sourceLineId === line.sourceLineId);
                const lot =
                  message?.lots.find((item) => item.sourceLineId === line.sourceLineId) ?? {
                    sourceLineId: line.sourceLineId,
                    quantity: line.sentQuantity,
                    unit: "EA" as const,
                    product: { productId: line.productId },
                    senderBatch: { batchId: "" },
                  };
                return row ? lineEditor(row, lot) : null;
              })}
              <label className="block space-y-1.5 text-sm font-medium">
                Lý do chênh lệch
                <textarea
                  className="min-h-24 w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  maxLength={1000}
                  required={selected.lines.some(
                    (line) =>
                      Number(
                        entries.find((row) => row.sourceLineId === line.sourceLineId)
                          ?.actualQuantity,
                      ) !== Number(line.sentQuantity),
                  )}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy}>
                Lưu số lượng / ánh xạ lô
              </Button>
            </form>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Sản phẩm</th>
                    <th className="px-3 py-2.5 font-semibold">Gửi</th>
                    <th className="px-3 py-2.5 font-semibold">Thực nhận</th>
                    <th className="px-3 py-2.5 font-semibold">Chênh</th>
                    <th className="px-3 py-2.5 font-semibold">Lô / kho</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.lines.map((line) => {
                    const batchCode =
                      Object.values(batches)
                        .flat()
                        .find((batch) => batch.id === line.batchId)?.localCode ?? "Lô đã gắn";
                    const warehouseName =
                      options.warehouses.find((warehouse) => warehouse.id === line.warehouseId)
                        ?.name ?? "Kho";
                    return (
                      <tr key={line.id} className="border-b border-border/70">
                        <td className="px-3 py-2.5">
                          {products[line.productId] ?? "Sản phẩm"}
                        </td>
                        <td className="px-3 py-2.5">{line.sentQuantity}</td>
                        <td className="px-3 py-2.5">{line.actualQuantity}</td>
                        <td className="px-3 py-2.5">
                          {(Number(line.sentQuantity) - Number(line.actualQuantity)).toFixed(3)}
                        </td>
                        <td className="px-3 py-2.5" title={line.batchId}>
                          {batchCode} · {warehouseName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {selected.status === "draft" && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={
                  busy ||
                  (Number(selected.discrepancyQuantity) !== 0 &&
                    !selected.discrepancyReason?.trim())
                }
                onClick={() => void act("confirm")}
              >
                Xác nhận thực nhận
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void act("cancel")}>
                Hủy bản nháp
              </Button>
            </div>
          )}

          {selected.status === "confirmed" && (
            <details className="rounded-lg border border-border bg-card p-4 text-sm">
              <summary className="cursor-pointer font-medium">Sự kiện đồng bộ</summary>
              <div className="mt-2 space-y-1 text-muted-foreground">
                <p>
                  Nội bộ: {selected.events.internal?.eventType ?? "—"} ·{" "}
                  {selected.events.internal?.status ?? "—"}
                </p>
                <p>
                  Phản hồi đối tác: {selected.events.reply?.eventType ?? "—"} ·{" "}
                  {selected.events.reply?.status ?? "—"} · lần thử{" "}
                  {selected.events.reply?.attempts ?? 0}
                </p>
              </div>
            </details>
          )}
        </section>
      )}
    </section>
  );
}
