// SPDX-License-Identifier: AGPL-3.0-only
/**
 * POST /api/v1/federation/link-requests — inbound partner link invitation (pre-M2M).
 * Creates/updates Partner + pending PartnerConnection (responder) for admin review.
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { createSystemRepos } from "@/contexts/system/infrastructure/prisma-repos";
import { clientIp, rateLimit } from "@/platform/security/rate-limit";
import { storePartnerReachableUrl } from "@/platform/federation/partner-url-reachability";
import { validatePartnerUrl } from "@/platform/security/ssrf";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

function asText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const limited = rateLimit(`federation-link-req:${clientIp(request)}`, 20, 60_000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "RATE_LIMITED" },
      {
        status: 429,
        headers: {
          "retry-after": String(limited.retryAfterSec),
          "x-request-id": requestId,
        },
      },
    );
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "BODY_REQUIRED" }, { status: 422 });

  const requesterInstanceId = asUuid(body.requesterInstanceId);
  const requesterPublicBaseUrl = asText(body.requesterPublicBaseUrl, 500);
  const displayName = asText(body.displayName, 200);
  const code = asText(body.code, 40);
  const requesterTokenUrl = asText(body.requesterTokenUrl, 500);
  const requesterInboundClientId = asText(body.requesterInboundClientId, 120);
  const requesterAudience = asText(body.requesterAudience, 120) ?? "erp-browser";
  const proposedResponderInboundClientId =
    asText(body.proposedResponderInboundClientId, 120) ?? `link-${randomUUID().slice(0, 8)}`;

  if (
    !requesterInstanceId ||
    !requesterPublicBaseUrl ||
    !displayName ||
    !code ||
    !requesterTokenUrl ||
    !requesterInboundClientId
  ) {
    return NextResponse.json({ error: "LINK_REQUEST_INVALID" }, { status: 422 });
  }

  try {
    validatePartnerUrl(requesterPublicBaseUrl);
    validatePartnerUrl(requesterTokenUrl);
  } catch {
    return NextResponse.json({ error: "LINK_URL_INVALID" }, { status: 422 });
  }

  const db = getPrismaClient();
  const org = await db.organization.findUnique({ where: { singletonSlot: 1 } });
  const localId =
    org?.instanceId?.trim() || process.env.NEXORA_ISSUER_INSTANCE_ID?.trim() || "";
  if (localId && requesterInstanceId === localId) {
    return NextResponse.json({ error: "PARTNER_SELF" }, { status: 422 });
  }

  const repos = createSystemRepos(db);
  const endpointUrl = storePartnerReachableUrl(
    `${requesterPublicBaseUrl.replace(/\/$/, "")}/api/v1/federation/events`,
  );
  const requesterTokenStored = storePartnerReachableUrl(requesterTokenUrl);
  const now = new Date();

  let partner = await repos.findPartnerByIssuer(requesterInstanceId);
  if (!partner) {
    // Avoid code collision with an unrelated local partner.
    let partnerCode = code;
    const clash = await db.partner.findUnique({ where: { code: partnerCode } });
    if (clash && clash.issuerInstanceId !== requesterInstanceId) {
      partnerCode = `${code.slice(0, 28)}-${requesterInstanceId.slice(0, 8)}`;
    }
    partner = await repos.createPartner({
      id: randomUUID(),
      issuerInstanceId: requesterInstanceId,
      code: partnerCode,
      displayName,
      createdBySub: "federation:link-request",
    });
  }

  const existing = await repos.findConnectionByPartnerId(partner.id);
  if (existing?.status === "active") {
    return NextResponse.json(
      { status: "already_active", partnerId: partner.id },
      { status: 200, headers: { "x-request-id": requestId } },
    );
  }

  // inboundClientId must be unique — reuse existing pending inbound if present.
  let inboundClientId = proposedResponderInboundClientId;
  if (existing?.inboundClientId) inboundClientId = existing.inboundClientId;
  else {
    const taken = await db.partnerConnection.findUnique({
      where: { inboundClientId },
    });
    if (taken && taken.partnerId !== partner.id) {
      inboundClientId = `link-${randomUUID().slice(0, 12)}`;
    }
  }

  const saved = await repos.upsertConnection({
    id: existing?.id ?? randomUUID(),
    partnerId: partner.id,
    endpointUrl,
    outboundTokenUrl: requesterTokenStored,
    outboundClientId: requesterInboundClientId,
    outboundSecretRef: existing?.outboundSecretRef?.startsWith("pending:")
      ? existing.outboundSecretRef
      : "pending:configure-local-secret",
    outboundAudience: requesterAudience,
    inboundClientId,
    allowedInboundScope: "federation:write",
    status: "pending",
    pendingRole: "responder",
    requestedAt: now,
    respondedAt: null,
    rotatedAt: existing ? now : null,
  });

  return NextResponse.json(
    {
      status: "accepted_for_review",
      partnerId: partner.id,
      connectionStatus: saved.status,
      pendingRole: saved.pendingRole,
    },
    { status: 202, headers: { "x-request-id": requestId } },
  );
}
