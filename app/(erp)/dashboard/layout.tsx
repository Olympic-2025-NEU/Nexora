// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";

/** Shell lives in app/(erp)/layout.tsx — do not wrap AppShell here. */
export const instant = false;

export default function SectionLayout({ children }: { children: ReactNode }) {
  return children;
}
