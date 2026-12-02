// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { adminApi } from "@/app/lib/admin-api";
import { isUuid, traceHubHref } from "@/app/lib/trace-hub";

type Product = { id: string; name: string };
type Batch = {
  id: string;
  localCode: string;
  qualityStatus: string;
  expiresOn: string | null;
  productId: string;
  originLot: { issuerInstanceId: string; lotId: string };
};

const qualityLabels: Record<string, string> = {
  available: "Khả dụng",
  inspect: "Đang kiểm",
  restricted: "Hạn chế",
};

function mapLookupError(raw: string, fallback: string) {
  if (raw === "BATCH_ID_INVALID") return "Mã lô không hợp lệ. Hãy chọn lại từ danh sách.";
  if (raw === "PRODUCT_LOOKUP_FAILED") return "Không tìm được sản phẩm. Thử lại với từ khóa khác.";
  if (raw === "BATCH_LOOKUP_FAILED") return "Không tải được danh sách lô của sản phẩm.";
  if (raw.startsWith("HTTP ") || /^[A-Z][A-Z0-9_]+$/.test(raw)) return fallback;
  return raw;
}

export function LotPicker() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function searchProducts(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setBatches([]);
    setSelectedProductId("");
    try {
      const params = new URLSearchParams({ limit: "20" });
      const q = query.trim();
      if (q) params.set("q", q);
      const response = await adminApi(`/api/v1/products?${params}`);
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const body = await response.json() as { data: Product[] };
      setProducts(body.data);
      if (!body.data.length) setError("Không tìm thấy sản phẩm.");
    } catch (cause) {
      const raw = cause instanceof Error ? cause.message : "PRODUCT_LOOKUP_FAILED";
      setError(mapLookupError(raw, "Không tìm được sản phẩm. Thử lại với từ khóa khác."));
    } finally {
      setLoading(false);
    }
  }

  async function loadBatches(productId: string) {
    setSelectedProductId(productId);
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ productId, limit: "50" });
      const response = await adminApi(`/api/v1/batches?${params}`);
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${response.status}`);
      }
      const body = await response.json() as { data: Batch[] };
      setBatches(body.data);
      if (!body.data.length) setError("Sản phẩm chưa có lô.");
    } catch (cause) {
      const raw = cause instanceof Error ? cause.message : "BATCH_LOOKUP_FAILED";
      setError(mapLookupError(raw, "Không tải được danh sách lô của sản phẩm."));
    } finally {
      setLoading(false);
    }
  }

  function openBatch(batchId: string) {
    if (!isUuid(batchId)) {
      setError("Mã lô không hợp lệ. Hãy chọn lại từ danh sách.");
      return;
    }
    router.push(traceHubHref({ batchId, direction: "backward" }));
  }

  return (
    <section className="mt-6 space-y-3" aria-label="Tìm lô theo sản phẩm">
      <h2 className="text-xl font-semibold">Tìm lô theo sản phẩm</h2>
      <p className="text-sm text-muted-foreground">
        Chọn sản phẩm và lô hàng để xem hành trình nguồn gốc hoặc phân phối đầu ra.
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={searchProducts}>
        <label className="flex min-w-72 flex-col gap-1 text-sm">
          Tên / mã sản phẩm
          <input
            className="rounded border p-2"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ví dụ: Gạo ST25"
          />
        </label>
        <button
          className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          disabled={loading}
          type="submit"
        >
          {loading ? "Đang tìm…" : "Tìm sản phẩm"}
        </button>
      </form>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {products.length > 0 ? (
        <ul className="space-y-2">
          {products.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                className={`w-full rounded border px-3 py-2 text-left text-sm ${
                  selectedProductId === product.id ? "border-primary bg-muted/40" : ""
                }`}
                onClick={() => void loadBatches(product.id)}
              >
                <span className="font-medium">{product.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {batches.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Mã lô</th>
                <th className="px-3 py-2.5 font-medium">Nguồn gốc lô</th>
                <th className="px-3 py-2.5 font-medium">Chất lượng</th>
                <th className="px-3 py-2.5 font-medium">HSD</th>
                <th className="px-3 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {batches.map((batch) => (
                <tr key={batch.id}>
                  <td className="px-3 py-2.5 font-medium">{batch.localCode}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {batch.originLot.issuerInstanceId}
                  </td>
                  <td className="px-3 py-2.5">
                    {qualityLabels[batch.qualityStatus] ?? batch.qualityStatus}
                  </td>
                  <td className="px-3 py-2.5">
                    {batch.expiresOn
                      ? new Date(batch.expiresOn).toLocaleDateString("vi-VN")
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      className="rounded border px-2 py-1 text-xs"
                      onClick={() => openBatch(batch.id)}
                    >
                      Truy xuất
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
