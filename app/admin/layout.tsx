// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";
import { AppShellBoundary } from "@/app/components/shell/AppShellBoundary";

/** AppShell auth gate is client-side — skip Instant Navigation validation here. */
export const instant = false;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AppShellBoundary>{children}</AppShellBoundary>;
}
