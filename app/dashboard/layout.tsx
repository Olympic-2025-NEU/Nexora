// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";

/** Shell lives in the root layout so nav changes do not remount chrome. */
export const instant = false;

export default function SectionLayout({ children }: { children: ReactNode }) {
  return children;
}
