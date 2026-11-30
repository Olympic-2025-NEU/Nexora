// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { PublicInvoiceTraceLoader } from "./_components/public-invoice-trace-loader";

/**
 * Keep this route static under Next 16 cacheComponents: do not await params /
 * Prisma on the server (DYNAMIC_SERVER_USAGE in production). Token is read via
 * useParams; data loads from the public API.
 */
export default function PublicInvoiceTracePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-600">Đang tải hóa đơn…</p>}>
      <PublicInvoiceTraceLoader />
    </Suspense>
  );
}
