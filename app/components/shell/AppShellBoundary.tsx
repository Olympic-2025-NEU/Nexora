// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense, type ReactNode } from "react";
import { AppShell } from "./AppShell";

/**
 * Next 16 cacheComponents: AppShell uses usePathname / client session helpers that
 * bail out to browser rendering. Without Suspense, `next build` prerender fails.
 *
 * Keep chrome dimensions in the fallback so first paint does not look like a
 * full-screen blank (content area may still stream in).
 */
export function AppShellBoundary({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full bg-background text-foreground">
          <div className="sticky top-0 hidden h-screen w-16 shrink-0 border-r border-border bg-card md:block" />
          <div className="flex min-h-screen min-w-0 flex-1 flex-col">
            <div className="h-14 shrink-0 border-b border-border" />
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              Loading…
            </div>
          </div>
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
