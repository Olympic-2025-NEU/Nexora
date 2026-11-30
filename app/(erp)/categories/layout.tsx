// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";
import { AppShellBoundary } from "@/app/components/shell/AppShellBoundary";

/** AppShell uses usePathname — block static prerender for category surfaces. */
export const instant = false;

export default function CategoriesLayout({ children }: { children: ReactNode }) {
  return <AppShellBoundary>{children}</AppShellBoundary>;
}
