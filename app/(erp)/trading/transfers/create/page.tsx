// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { TransfersClient } from "../_components/transfers-client";

/** issueId from useSearchParams in TransfersClient (cacheComponents-safe). */
export default function CreateTransferPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <TransfersClient creating />
    </Suspense>
  );
}
