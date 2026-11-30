// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { PartnerOutboundClient } from "./_components/partner-outbound-client";

export default function PartnerOutboundPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl p-4 text-sm text-muted-foreground">…</main>}>
      <PartnerOutboundClient />
    </Suspense>
  );
}
