// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { TraceStatus } from "./trace-status";
import { LotDashboardClient } from "./lot-dashboard-client";
import { LotJourneyClient } from "./lot-journey-client";
import { BackwardTrace } from "./backward-trace";
import { ForwardImpact } from "./forward-impact";
import { QrPassport } from "./qr-passport";
import { TraceEvidence } from "./trace-evidence";
import { FederationShare } from "./federation-share";
import { isUuid, parseTraceDirection } from "@/app/lib/trace-hub";

function TraceHubBody() {
  const search = useSearchParams();
  const batchIdRaw = search.get("batchId")?.trim() ?? "";
  const documentIdRaw = search.get("documentId")?.trim() ?? "";
  const direction = parseTraceDirection(search.get("direction"));
  const batchId = isUuid(batchIdRaw) ? batchIdRaw : "";
  const documentId = isUuid(documentIdRaw) ? documentIdRaw : "";
  const invalidBatch = Boolean(batchIdRaw) && !batchId;

  return (
    <>
      <div className="mb-4 rounded-xl border border-border bg-card px-4 py-2 text-xs text-muted-foreground"><TraceStatus /></div>
      {invalidBatch ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          Mã lô trên đường dẫn không hợp lệ. Hãy chọn sản phẩm và lô từ công cụ tìm kiếm bên dưới.
        </p>
      ) : null}
      <LotDashboardClient selectedBatchId={batchId} />
      {batchId && <>
        <LotJourneyClient batchId={batchId} documentId={documentId} />
        <QrPassport key={batchId} initialBatchId={batchId} />
      </>}
      <details className="mt-8 rounded-2xl border border-border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-medium">Công cụ truy xuất và đối soát chuyên sâu</summary>
        <p className="mt-2 text-muted-foreground">Dành cho người cần kiểm tra chứng từ, tác động phía sau và bằng chứng kỹ thuật.</p>
        <BackwardTrace initialBatchId={batchId} initialDocumentId={documentId}
          autoLoad={Boolean(batchId) && direction === "backward"} />
        <ForwardImpact initialBatchId={batchId} autoLoad={Boolean(batchId) && direction === "forward"} />
        <TraceEvidence />
        <FederationShare />
      </details>
    </>
  );
}

export function TraceHubClient() {
  return (
    <Suspense fallback={<p role="status">Đang tải hub truy xuất…</p>}>
      <TraceHubBody />
    </Suspense>
  );
}
