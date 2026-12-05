// SPDX-License-Identifier: AGPL-3.0-only
import { IncidentInboxClient } from "./_components/incident-inbox-client";

export default function TraceIncidentsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <IncidentInboxClient />
    </main>
  );
}
