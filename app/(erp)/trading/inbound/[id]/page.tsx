// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { InboundFormClient } from "../_components/inbound-form-client";

/** Id/kind come from useParams/useSearchParams in the client (cacheComponents-safe). */
export default function InboundDetailPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <InboundFormClient />
    </Suspense>
  );
}
