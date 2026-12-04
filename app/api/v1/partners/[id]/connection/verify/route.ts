// SPDX-License-Identifier: AGPL-3.0-only
/**
 * POST /api/v1/partners/{id}/connection/verify
 * Server-side M2M handshake: call partner connectivity and match instanceId (ADR 0021).
 */
import type { NextRequest } from "next/server";
import { checkPolicy } from "@/platform/access/policy";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { createSystemRepos } from "@/contexts/system/infrastructure/prisma-repos";
import { fail, mapRouteError, ok } from "@/contexts/system/application/http";
import { resolveUserActor } from "@/composition/system";
import { DomainError } from "@/platform/kernel/errors";
import { processReachableUrl } from "@/platform/federation/partner-url-reachability";
import { validatePartnerUrl } from "@/platform/security/ssrf";
import { resolveFederationSecret } from "@/workers/federation-outbound";

type Params = { params: Promise<{ id: string }> };

function connectivityUrl(endpointUrl: string): string {
  const parsed = new URL(processReachableUrl(endpointUrl));
  return `${parsed.origin}/api/v1/federation/connectivity`;
}

export async function POST(request: NextRequest, context: Params): Promise<Response> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const { id } = await context.params;
  try {
    const actor = await resolveUserActor(request);
    const { allowed } = checkPolicy(actor, "admin:partner:connection:manage");
    if (!allowed) return fail("POLICY_DENIED", 403, requestId);

    const db = getPrismaClient();
    const repos = createSystemRepos(db);
    const partner = await repos.findPartnerById(id);
    if (!partner) return fail("PARTNER_NOT_FOUND", 404, requestId);
    const conn = await repos.findConnectionByPartnerId(id);
    if (!conn) return fail("CONNECTION_NOT_FOUND", 404, requestId);
    if (conn.status === "disabled") throw new DomainError("CONNECTION_DISABLED", 409);
    if (conn.status !== "active") {
      throw new DomainError("CONNECTION_NOT_ACTIVE", 409);
    }

    validatePartnerUrl(conn.endpointUrl);
    validatePartnerUrl(conn.outboundTokenUrl);

    const secret = await resolveFederationSecret(conn.outboundSecretRef);
    const form = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: conn.outboundClientId,
      client_secret: secret,
      scope: "federation:write",
      audience: conn.outboundAudience,
    });
    const tokenRes = await fetch(processReachableUrl(conn.outboundTokenUrl), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
    });
    if (!tokenRes.ok) throw new DomainError("LINK_TOKEN_FAILED", 502);
    const tokenBody = (await tokenRes.json()) as { access_token?: string; token_type?: string };
    if (typeof tokenBody.access_token !== "string" || tokenBody.token_type !== "Bearer") {
      throw new DomainError("LINK_TOKEN_INVALID", 502);
    }

    const probeRes = await fetch(connectivityUrl(conn.endpointUrl), {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenBody.access_token}`,
        "content-type": "application/json",
        "x-request-id": requestId,
      },
      body: "{}",
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!probeRes.ok) throw new DomainError("LINK_PROBE_FAILED", 502);
    const probe = (await probeRes.json()) as {
      status?: string;
      instanceId?: string | null;
      publicBaseUrl?: string | null;
    };
    const remoteId = typeof probe.instanceId === "string" ? probe.instanceId.trim() : "";
    if (!remoteId || remoteId !== partner.issuerInstanceId) {
      throw new DomainError("LINK_IDENTITY_MISMATCH", 409);
    }

    await db.partnerConnection.update({
      where: { id: conn.id },
      data: { lastVerifiedAt: new Date(), updatedAt: new Date() },
    });

    return ok(
      {
        status: "verified",
        instanceId: remoteId,
        publicBaseUrl: probe.publicBaseUrl ?? null,
        partnerId: partner.id,
        issuerInstanceId: partner.issuerInstanceId,
      },
      requestId,
    );
  } catch (err) {
    return mapRouteError(err, requestId);
  }
}
