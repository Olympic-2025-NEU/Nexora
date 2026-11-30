// SPDX-License-Identifier: AGPL-3.0-only
/**
 * POST /api/v1/federation/link-requests/accept
 * Responder activates our pending initiator connection via M2M (pending allowed).
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyBearerToken, TokenError } from "@/platform/identity/token";
import { resolvePartnerActor, PartnerActorError } from "@/platform/identity/partner-actor";
import { partnerConnectionRepository } from "@/composition/system";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { createSystemRepos } from "@/contexts/system/infrastructure/prisma-repos";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const tokenOptions = {
    jwksUri: process.env.OIDC_JWKS_URL ?? process.env.OIDC_JWKS_URI ?? "",
    issuer: process.env.OIDC_ISSUER_URL ?? "",
    audience: process.env.OIDC_AUDIENCE ?? "",
  };

  let claims;
  try {
    claims = await verifyBearerToken(request.headers.get("authorization"), tokenOptions);
  } catch (err) {
    if (err instanceof TokenError) {
      return NextResponse.json({ error: err.code }, { status: err.httpStatus });
    }
    return NextResponse.json({ error: "AUTH_FAILED" }, { status: 401 });
  }

  try {
    const actor = await resolvePartnerActor(
      claims as Parameters<typeof resolvePartnerActor>[0],
      partnerConnectionRepository(),
      { allowPending: true },
    );

    const body = (await request.json().catch(() => ({}))) as {
      decision?: string;
      responderInstanceId?: string;
    };
    const decision = body.decision === "reject" ? "reject" : "accept";

    const db = getPrismaClient();
    const repos = createSystemRepos(db);
    const conn = await repos.findConnectionByPartnerId(actor.partnerId);
    if (!conn) {
      return NextResponse.json({ error: "CONNECTION_NOT_FOUND" }, { status: 404 });
    }
    if (conn.status === "active" && decision === "accept") {
      return NextResponse.json(
        { status: "already_active", partnerId: actor.partnerId },
        { status: 200, headers: { "x-request-id": requestId } },
      );
    }
    if (conn.status !== "pending" && conn.status !== "active") {
      return NextResponse.json({ error: "CONNECTION_NOT_PENDING" }, { status: 409 });
    }

    const now = new Date();
    await db.partnerConnection.update({
      where: { id: conn.id },
      data: {
        status: decision === "accept" ? "active" : "disabled",
        pendingRole: null,
        respondedAt: now,
        updatedAt: now,
        version: { increment: 1 },
      },
    });

    return NextResponse.json(
      {
        status: decision === "accept" ? "active" : "disabled",
        partnerId: actor.partnerId,
        responderInstanceId: body.responderInstanceId ?? null,
      },
      { status: 200, headers: { "x-request-id": requestId } },
    );
  } catch (err) {
    if (err instanceof PartnerActorError) {
      return NextResponse.json({ error: err.code }, { status: err.httpStatus });
    }
    return NextResponse.json({ error: "LINK_ACCEPT_FAILED" }, { status: 500 });
  }
}
