// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";
import { AppShellBoundary } from "@/app/components/shell/AppShellBoundary";

/**
 * One persistent ERP shell for authenticated workspace routes.
 * Must live in this route group — wrapping `{children}` with a Client shell in
 * the root layout causes Soft Nav / Instant Navigation to nest a second shell
 * inside the content area (admin/settings pages especially).
 *
 * Section layouts under (erp) must NOT wrap AppShell again.
 */
export const instant = false;

export default function ErpLayout({ children }: { children: ReactNode }) {
  return <AppShellBoundary>{children}</AppShellBoundary>;
}
