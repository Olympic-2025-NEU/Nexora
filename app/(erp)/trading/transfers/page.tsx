// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { TransfersClient } from "./_components/transfers-client";

export default function TransfersPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <TransfersClient />
    </Suspense>
  );
}
