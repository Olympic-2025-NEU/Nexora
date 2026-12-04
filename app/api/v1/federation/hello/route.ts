// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GET /api/v1/federation/hello — public identity probe for partner link health-check.
 * No M2M required (bootstrap before inbound client mapping exists).
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { clientIp, rateLimit } from "@/platform/security/rate-limit";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const limited = rateLimit(`federation-hello:${clientIp(request)}`, 30, 60_000);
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

  const org = await getPrismaClient().organization.findUnique({
    where: { singletonSlot: 1 },
    select: { instanceId: true, code: true, name: true, status: true },
  });
  if (!org || org.status !== "active") {
    return NextResponse.json({ error: "INSTANCE_UNAVAILABLE" }, { status: 503 });
  }

  const instanceId =
    org.instanceId?.trim() ||
    process.env.NEXORA_ISSUER_INSTANCE_ID?.trim() ||
    null;
  if (!instanceId) {
    return NextResponse.json({ error: "INSTANCE_ID_NOT_CONFIGURED" }, { status: 503 });
  }

  const publicBaseUrl =
    process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ||
    (() => {
      try {
        return new URL(request.url).origin;
      } catch {
        return null;
      }
    })();

  return NextResponse.json(
    {
      instanceId,
      publicBaseUrl,
      organizationCode: org.code,
      displayName: org.name,
    },
    { status: 200, headers: { "x-request-id": requestId } },
  );
}
