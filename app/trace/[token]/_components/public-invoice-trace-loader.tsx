// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PublicInvoiceTraceClient } from "./public-invoice-trace-client";

type PortalView = {
  enterprise: { displayName: string; logoUrl: string | null };
  order: { publicRef: string; fulfilledAt: string };
  lines: {
    lineKey: string;
    productName: string;
    publicLotCode: string;
    quantity: string;
    unit: string;
    originSummary: string | null;
    expiresOn: string | null;
    safetyStatus: "normal" | "investigating" | "quarantined" | "recalled";
    report: {
      code: string;
      status: "submitted" | "investigating" | "resolved" | "rejected";
      updatedAt: string;
    } | null;
    journey: { state: string; gaps: string[]; steps: {
      type: string; occurredAt: string; verificationState: string }[] } | null;
    custodyRoute: string[];
    custodyTrailComplete: boolean;
  }[];
  asOf: string;
};

export function PublicInvoiceTraceLoader() {
  const params = useParams<{ token: string }>();
  const token = typeof params.token === "string" ? params.token : "";
  const [view, setView] = useState<PortalView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!token) {
        if (!cancelled) setError("NOT_FOUND");
        return;
      }
      try {
        const response = await fetch(
          `/api/v1/public/orders/trace/${encodeURIComponent(token)}`,
          { cache: "no-store" },
        );
        if (response.status === 404) {
          if (!cancelled) setError("NOT_FOUND");
          return;
        }
        const body = await response.json() as { data?: PortalView; error?: string };
        if (!response.ok || !body.data) {
          if (!cancelled) setError(body.error ?? `HTTP ${response.status}`);
          return;
        }
        if (!cancelled) setView(body.data);
      } catch {
        if (!cancelled) setError("LOAD_FAILED");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (error === "NOT_FOUND") {
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center text-slate-800">
        <h1 className="text-xl font-semibold">Không tìm thấy hóa đơn</h1>
        <p className="mt-2 text-sm text-slate-600">Mã QR không hợp lệ hoặc đã thu hồi.</p>
      </main>
    );
  }
  if (error) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center text-slate-800">
        <h1 className="text-xl font-semibold">Không tải được dữ liệu</h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
      </main>
    );
  }
  if (!view || !token) {
    return <p className="p-6 text-sm text-slate-600">Đang tải hóa đơn…</p>;
  }
  return <PublicInvoiceTraceClient token={token} initial={view} />;
}
