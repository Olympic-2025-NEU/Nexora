// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { PosClient } from "./_components/pos-client";

export const instant = false;

export default function PosPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <PosClient />
    </Suspense>
  );
}
