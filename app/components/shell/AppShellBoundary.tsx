// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense, type ReactNode } from "react";
import { AppShell } from "./AppShell";

/**
 * Next 16 cacheComponents: AppShell uses usePathname / client session helpers that
 * bail out to browser rendering. Without Suspense, `next build` prerender fails.
 */
export function AppShellBoundary({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
