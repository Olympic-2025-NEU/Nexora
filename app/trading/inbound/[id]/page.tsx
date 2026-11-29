// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { InboundFormClient } from "../_components/inbound-form-client";

export const instant = false;

async function InboundDetailBody({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const { id } = await params;
  const { kind } = await searchParams;
  const initialKind = kind === "nexora" ? "nexora" : kind === "local" ? "local" : undefined;
  return <InboundFormClient id={id} initialKind={initialKind} />;
}

export default function InboundDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <InboundDetailBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}
