// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";
import { AppShellBoundary } from "@/app/components/shell/AppShellBoundary";

export default function InventoryLayout({ children }: { children: ReactNode }) {
  return <AppShellBoundary>{children}</AppShellBoundary>;
}
