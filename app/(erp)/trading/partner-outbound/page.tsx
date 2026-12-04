// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { PartnerOutboundClient } from "./_components/partner-outbound-client";

export default function PartnerOutboundPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <PartnerOutboundClient />
    </Suspense>
  );
}
