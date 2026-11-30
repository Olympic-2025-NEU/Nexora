// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense, type ReactNode } from "react";

export default function TraceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      {children}
    </Suspense>
  );
}
