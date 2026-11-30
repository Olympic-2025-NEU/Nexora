// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { InboundIndexClient } from "./_components/inbound-index-client";

export default function InboundPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <InboundIndexClient />
    </Suspense>
  );
}
