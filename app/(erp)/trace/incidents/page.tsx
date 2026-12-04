// SPDX-License-Identifier: AGPL-3.0-only
import { IncidentInboxClient } from "./_components/incident-inbox-client";

export default function TraceIncidentsPage() {
  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="text-2xl font-semibold">Sự cố khách hàng (QR hóa đơn)</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Tiếp nhận phản ánh từ cổng công khai `/trace/{"{token}"}`. Tách biệt QualityIssue nội bộ (P12).
      </p>
      <IncidentInboxClient />
    </main>
  );
}
