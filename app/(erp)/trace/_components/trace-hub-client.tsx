// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useCallback, useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Modal } from "@/app/components/ui/modal";
import { useT } from "@/app/i18n/LocaleProvider";
import { adminApi } from "@/app/lib/admin-api";
import { isUuid, parseTraceDirection } from "@/app/lib/trace-hub";
import { TraceStatus } from "./trace-status";
import { LotDashboardClient } from "./lot-dashboard-client";
import { LotJourneyClient } from "./lot-journey-client";
import { BackwardTrace } from "./backward-trace";
import { ForwardImpact } from "./forward-impact";
import { QrPassport } from "./qr-passport";
import { TraceEvidence } from "./trace-evidence";
import { FederationShare } from "./federation-share";

function TraceHubBody() {
  const t = useT();
  const router = useRouter();
  const search = useSearchParams();
  const batchIdRaw = search.get("batchId")?.trim() ?? "";
  const documentIdRaw = search.get("documentId")?.trim() ?? "";
  const direction = parseTraceDirection(search.get("direction"));
  const batchId = isUuid(batchIdRaw) ? batchIdRaw : "";
  const documentId = isUuid(documentIdRaw) ? documentIdRaw : "";
  const invalidBatch = Boolean(batchIdRaw) && !batchId;
  const defaultJourneyTitle = t("trace.journeyTitle");
  const [lotTitle, setLotTitle] = useState<string | null>(null);
  const modalTitle = batchId ? (lotTitle ?? defaultJourneyTitle) : defaultJourneyTitle;

  useEffect(() => {
    if (!batchId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setLotTitle(null);
    });
    void adminApi(`/api/v1/trace/lots?batchId=${encodeURIComponent(batchId)}&limit=1`)
      .then(async (response) => {
        if (!response.ok || !active) return;
        const body = (await response.json()) as {
          data?: { items?: { productName?: string; localCode?: string }[] };
        };
        const lot = body.data?.items?.[0];
        if (lot && active) {
          setLotTitle(
            [lot.productName, lot.localCode].filter(Boolean).join(" · ") || null,
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [batchId, defaultJourneyTitle]);

  const closeJourney = useCallback(() => {
    const next = new URLSearchParams(search.toString());
    next.delete("batchId");
    next.delete("documentId");
    const qs = next.toString();
    router.replace(qs ? `/trace?${qs}` : "/trace", { scroll: false });
  }, [router, search]);

  return (
    <>
      <div className="mb-4 rounded-lg border border-border/80 bg-muted/40 px-4 py-2 text-xs text-muted-foreground dark:bg-muted/20">
        <TraceStatus />
      </div>
      {invalidBatch ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          Mã lô trên đường dẫn không hợp lệ. Hãy chọn sản phẩm và lô từ danh sách bên dưới.
        </p>
      ) : null}
      <LotDashboardClient selectedBatchId={batchId} />
      <Modal open={Boolean(batchId)} onClose={closeJourney} title={modalTitle} size="lg">
        <div className="space-y-6">
          <LotJourneyClient batchId={batchId} documentId={documentId} compact />
          <QrPassport key={batchId} initialBatchId={batchId} />
        </div>
      </Modal>
      <details className="mt-8 rounded-2xl border border-border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Công cụ truy xuất và đối soát chuyên sâu
        </summary>
        <p className="mt-2 text-muted-foreground">
          Dành cho người cần kiểm tra chứng từ, tác động phía sau và bằng chứng kỹ thuật.
        </p>
        <BackwardTrace
          initialBatchId={batchId}
          initialDocumentId={documentId}
          autoLoad={Boolean(batchId) && direction === "backward"}
        />
        <ForwardImpact
          initialBatchId={batchId}
          autoLoad={Boolean(batchId) && direction === "forward"}
        />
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
