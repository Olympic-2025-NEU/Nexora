// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { TransfersClient } from "../_components/transfers-client";

export const instant = false;

async function CreateTransferForm({
  searchParams,
}: {
  searchParams: Promise<{ issueId?: string }>;
}) {
  const { issueId } = await searchParams;
  return <TransfersClient creating presetIssueId={issueId ?? ""} />;
}

export default function CreateTransferPage({
  searchParams,
}: {
  searchParams: Promise<{ issueId?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <CreateTransferForm searchParams={searchParams} />
    </Suspense>
  );
}
