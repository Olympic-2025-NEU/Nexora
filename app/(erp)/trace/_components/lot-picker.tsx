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
      setError(cause instanceof Error ? cause.message : "PRODUCT_LOOKUP_FAILED");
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
      setError(cause instanceof Error ? cause.message : "BATCH_LOOKUP_FAILED");
    } finally {
      setLoading(false);
    }
  }

  function openBatch(batchId: string) {
    if (!isUuid(batchId)) {
      setError("BATCH_ID_INVALID");
      return;
    }
    router.push(traceHubHref({ batchId, direction: "backward" }));
  }

  return (
    <section className="mt-6 space-y-3" aria-label="Tìm lô theo sản phẩm">
      <h2 className="text-xl font-semibold">Tìm lô theo sản phẩm</h2>
      <p className="text-sm text-muted-foreground">
        Chọn một sản phẩm, rồi chọn đúng lô trước khi mở graph truy xuất.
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
                <span className="ml-2 font-mono text-xs text-muted-foreground">{product.id}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {batches.length > 0 ? (
        <div className="overflow-x-auto rounded border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="p-2">Mã lô</th>
                <th className="p-2">Issuer / origin</th>
                <th className="p-2">Chất lượng</th>
                <th className="p-2">HSD</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {batches.map((batch) => (
                <tr key={batch.id} className="border-b">
                  <td className="p-2 font-medium">{batch.localCode}</td>
                  <td className="p-2 font-mono text-xs">
                    {batch.originLot.issuerInstanceId}/{batch.originLot.lotId}
                  </td>
                  <td className="p-2">{batch.qualityStatus}</td>
                  <td className="p-2">
                    {batch.expiresOn
                      ? new Date(batch.expiresOn).toLocaleDateString("vi-VN")
                      : "—"}
                  </td>
                  <td className="p-2">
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
