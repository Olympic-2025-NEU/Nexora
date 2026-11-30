// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { InboundFormClient } from "../_components/inbound-form-client";

/**
 * Keep this route static under Next 16 cacheComponents: do not await searchParams
 * on the server (DYNAMIC_SERVER_USAGE in production). Query is read via useSearchParams.
 */
export default function InboundNewPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <InboundFormClient />
    </Suspense>
  );
}
