// SPDX-License-Identifier: AGPL-3.0-only
import { TraceHubClient } from "./_components/trace-hub-client";

export default function TracePage() {
  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-2xl font-semibold">Truy xuất nguồn gốc</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Tra cứu hành trình nguồn gốc sản phẩm theo mã lô, chứng từ hoặc đơn bán hàng.
      </p>
      <TraceHubClient />
    </main>
  );
}
