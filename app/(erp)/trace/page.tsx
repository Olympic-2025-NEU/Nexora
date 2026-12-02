// SPDX-License-Identifier: AGPL-3.0-only
import { TraceHubClient } from "./_components/trace-hub-client";

export default function TracePage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <TraceHubClient />
    </main>
  );
}
