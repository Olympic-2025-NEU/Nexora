// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useT } from "@/app/i18n/LocaleProvider";
import {
  clearSession,
  fetchMe,
  getAccessToken,
  getCachedMe,
  type MeResponse,
} from "@/app/lib/session";
import {
  AppSidebar,
  readSidebarPinned,
  writeSidebarPinned,
} from "./AppSidebar";
import { MobileDrawer } from "./MobileDrawer";
import { SystemHeader } from "./SystemHeader";
import { APP_NAV, filterNavByRoles } from "./nav-config";

function WorkspaceLoading() {
  const t = useT();
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
      {t("shell.loadingSession")}
    </div>
  );
}

function redirectToLogin(pathname: string, search: string): void {
  const next = `${pathname}${search}`;
  const qs = next && next !== "/login" ? `?next=${encodeURIComponent(next)}` : "";
  window.location.replace(`/login${qs}`);
}

/** One shared ERP shell; system admin is reached via user menu / settings flyout. */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const [me, setMe] = useState<MeResponse | null>(() => getCachedMe());
  const [loading, setLoading] = useState(() => !getCachedMe());
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Read pin state synchronously so remounts never flash collapsed → expanded.
  const [pinned, setPinned] = useState(() => readSidebarPinned());

  const isPublicPassthrough =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/logout" ||
    pathname === "/reset-password" ||
    pathname === "/admin/login" ||
    pathname.startsWith("/passport");

  // Load / refresh session once per shell mount (cached across soft navigations).
  useEffect(() => {
    if (isPublicPassthrough) return;

    let cancelled = false;
    void (async () => {
      const token = getAccessToken();
      // #region agent log
      fetch("http://127.0.0.1:7752/ingest/f2d8b1c6-96dd-4b73-9fe1-f1ba5a355340", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "b304ce" },
        body: JSON.stringify({
          sessionId: "b304ce",
          runId: "post-fix",
          hypothesisId: "A,C",
          location: "AppShell.tsx:session-effect",
          message: "session load start",
          data: {
            pathname,
            hasToken: Boolean(token),
            tokenIss: (() => {
              try {
                if (!token) return null;
                const p = token.split(".")[1];
                if (!p) return null;
                const b64 = p.replace(/-/g, "+").replace(/_/g, "/");
                const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
                return (JSON.parse(atob(pad)) as { iss?: string }).iss ?? null;
              } catch {
                return "decode_failed";
              }
            })(),
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      if (!token) {
        await Promise.resolve();
        if (!cancelled) redirectToLogin(pathname, window.location.search);
        return;
      }
      const cached = getCachedMe();
      if (cached) {
        setMe(cached);
        setLoading(false);
      }

      // Retry through HMR / gateway compile blips instead of wiping the session.
      const delays = [0, 400, 1000];
      for (let i = 0; i < delays.length; i++) {
        if (delays[i] > 0) {
          await new Promise((r) => setTimeout(r, delays[i]));
        }
        if (cancelled) return;
        try {
          const next = await fetchMe({ force: i > 0 });
          if (cancelled) return;
          // #region agent log
          fetch("http://127.0.0.1:7752/ingest/f2d8b1c6-96dd-4b73-9fe1-f1ba5a355340", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "b304ce" },
            body: JSON.stringify({
              sessionId: "b304ce",
              runId: "post-fix",
              hypothesisId: "A,B",
              location: "AppShell.tsx:fetchMe-result",
              message: "fetchMe returned",
              data: { attempt: i, ok: Boolean(next), hasUserId: Boolean(next?.userId) },
              timestamp: Date.now(),
            }),
          }).catch(() => {});
          // #endregion
          if (!next) {
            // Only definitive auth loss (401 after refresh) returns null.
            clearSession();
            // #region agent log
            fetch("http://127.0.0.1:7752/ingest/f2d8b1c6-96dd-4b73-9fe1-f1ba5a355340", {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "b304ce" },
              body: JSON.stringify({
                sessionId: "b304ce",
                runId: "post-fix",
                hypothesisId: "A,B",
                location: "AppShell.tsx:logout-redirect",
                message: "clearSession + redirectToLogin after fetchMe null",
                data: { pathname, attempt: i },
                timestamp: Date.now(),
              }),
            }).catch(() => {});
            // #endregion
            redirectToLogin(pathname, window.location.search);
            return;
          }
          setMe(next);
          setLoading(false);
          return;
        } catch {
          if (cancelled) return;
          // Keep trying while the Bearer token is still present.
          if (!getAccessToken()) {
            redirectToLogin(pathname, window.location.search);
            return;
          }
        }
      }

      // Still no /me after retries: keep tokens (do not clear). Use cache if any.
      if (cancelled) return;
      const fallback = getCachedMe();
      if (fallback) {
        setMe(fallback);
        setLoading(false);
      }
      // Token present but /me unreachable — stay on loading gate; next navigation
      // or manual refresh will retry without forcing a login bounce.
    })();
    return () => {
      cancelled = true;
    };
    // Intentionally omit pathname — avoid /me on every soft navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount / public-gate only
  }, [isPublicPassthrough]);

  // Soft navigations: only ensure the token is still present.
  useEffect(() => {
    if (isPublicPassthrough) return;
    if (!getAccessToken()) {
      redirectToLogin(pathname, window.location.search);
    }
  }, [isPublicPassthrough, pathname]);

  const navGroups = useMemo(
    () => (me ? filterNavByRoles(APP_NAV, me.roles) : []),
    [me],
  );

  if (isPublicPassthrough) {
    return <>{children}</>;
  }

  // Always keep `{children}` in the tree so Instant Navigation can validate
  // page segments (Next.js drops validation when a Client shell omits children).
  // Prefer chrome + content loader over a blank full-screen gate when possible.
  if (loading || !me) {
    return (
      <div className="flex min-h-full bg-background text-foreground">
        <div className="sticky top-0 hidden h-screen w-16 shrink-0 border-r border-border bg-card md:block" />
        <div className="flex min-h-screen min-w-0 flex-1 flex-col">
          <div className="h-14 shrink-0 border-b border-border" />
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
            {/* Always the same on SSR + first client paint: getAccessToken() is
                sessionStorage-only and would hydrate as "redirectLogin" vs "loadingSession". */}
            {t("shell.loadingSession")}
          </div>
        </div>
        <div className="hidden" aria-hidden>
          {children}
        </div>
      </div>
    );
  }

  const roles = me.roles;
  const collapsed = !pinned;

  return (
    <div className="flex min-h-full bg-background text-foreground" data-purpose="app-body-container">
      <div className="sticky top-0 z-40 hidden h-screen md:flex">
        <AppSidebar
          groups={navGroups}
          collapsed={collapsed}
          pinned={pinned}
          hoverFlyout
          onPinnedChange={(next) => {
            setPinned(next);
            writeSidebarPinned(next);
          }}
        />
      </div>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <SystemHeader
          userId={me.userId}
          displayName={me.displayName}
          roles={roles}
          onOpenMobileNav={() => setDrawerOpen(true)}
        />

        <MobileDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          groups={navGroups}
          roles={roles}
        />

        <main
          className="w-full flex-1 px-4 py-6 lg:px-6"
          data-purpose="workspace-content"
        >
          <Suspense fallback={<WorkspaceLoading />}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}
