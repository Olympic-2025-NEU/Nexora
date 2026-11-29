// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { InboundFormClient } from "../_components/inbound-form-client";

export const instant = false;

async function InboundNewBody({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; messageId?: string }>;
}) {
  const { kind, messageId } = await searchParams;
  const initialKind = kind === "nexora" ? "nexora" : kind === "local" ? "local" : undefined;
  return (
    <InboundFormClient
      initialKind={initialKind}
      initialMessageId={messageId || undefined}
    />
  );
}

export default function InboundNewPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; messageId?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <InboundNewBody searchParams={searchParams} />
    </Suspense>
  );
}
