// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { PartnerOutboundDetailClient } from "../_components/partner-outbound-detail-client";

export default function PartnerOutboundDetailPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <PartnerOutboundDetailClient />
    </Suspense>
  );
}
