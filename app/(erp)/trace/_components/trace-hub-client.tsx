// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { TraceStatus } from "./trace-status";
import { LotPicker } from "./lot-picker";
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
      <TraceStatus />
      {invalidBatch ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          Mã lô trên đường dẫn không hợp lệ. Hãy chọn sản phẩm và lô từ công cụ tìm kiếm bên dưới.
        </p>
      ) : null}
      <LotPicker />
      <BackwardTrace
        initialBatchId={batchId}
        initialDocumentId={documentId}
        autoLoad={Boolean(batchId) && direction === "backward"}
      />
      <ForwardImpact
        initialBatchId={batchId}
        autoLoad={Boolean(batchId) && direction === "forward"}
      />
      <QrPassport />
      <TraceEvidence />
      <FederationShare />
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
