// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { PartnerOutboundCreateClient } from "../_components/partner-outbound-create-client";

export default function PartnerOutboundNewPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <PartnerOutboundCreateClient />
    </Suspense>
  );
}
