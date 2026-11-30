// SPDX-License-Identifier: AGPL-3.0-only
/**
 * POST /api/v1/partners/{id}/connection/request
 * Health-check remote hello, mark local connection pending(initiator), POST link-request.
 */
import type { NextRequest } from "next/server";
import { checkPolicy } from "@/platform/access/policy";
import { getPrismaClient } from "@/platform/persistence/prisma";
import { createSystemRepos } from "@/contexts/system/infrastructure/prisma-repos";
import { fail, mapRouteError, ok, projectConnectionView } from "@/contexts/system/application/http";
import { resolveUserActor } from "@/composition/system";
import { DomainError } from "@/platform/kernel/errors";
import { validatePartnerUrl } from "@/platform/security/ssrf";

type Params = { params: Promise<{ id: string }> };

function helloUrl(endpointUrl: string): string {
  return `${new URL(endpointUrl).origin}/api/v1/federation/hello`;
}

function linkRequestUrl(endpointUrl: string): string {
  return `${new URL(endpointUrl).origin}/api/v1/federation/link-requests`;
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
    if (conn.status === "active") {
      return ok({ status: "already_active", connection: projectConnectionView(conn) }, requestId);
    }

    validatePartnerUrl(conn.endpointUrl);

    const org = await db.organization.findUniqueOrThrow({ where: { singletonSlot: 1 } });
    const localBase = (process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
    if (!localBase) throw new DomainError("PUBLIC_BASE_URL_REQUIRED", 500);

    // Prefer host-reachable origin when calling from this process (may be host Next).
    const probeBase = new URL(conn.endpointUrl).origin;
    const helloRes = await fetch(helloUrl(conn.endpointUrl), {
      method: "GET",
      headers: { "x-request-id": requestId },
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
    });
    if (!helloRes.ok) throw new DomainError("LINK_HELLO_FAILED", 502);
    const hello = (await helloRes.json()) as {
      instanceId?: string;
      publicBaseUrl?: string | null;
    };
    const remoteId = typeof hello.instanceId === "string" ? hello.instanceId.trim() : "";
    if (!remoteId || remoteId !== partner.issuerInstanceId) {
      throw new DomainError("LINK_IDENTITY_MISMATCH", 409);
    }

    const now = new Date();
    const pending = await repos.upsertConnection({
      ...conn,
      status: "pending",
      pendingRole: "initiator",
      requestedAt: conn.requestedAt ?? now,
      respondedAt: null,
      rotatedAt: now,
    });

    // Peer reaches us via our published PUBLIC_BASE_URL (ADR 0021).
    const tokenUrl = `${localBase}/realms/nexora/protocol/openid-connect/token`;

    const payload = {
      requesterInstanceId: org.instanceId,
      requesterPublicBaseUrl: localBase,
      displayName: org.name,
      code: org.code,
      requesterTokenUrl: tokenUrl,
      requesterInboundClientId: conn.inboundClientId,
      requesterAudience: conn.outboundAudience || "erp-browser",
      proposedResponderInboundClientId: conn.outboundClientId,
    };

    const remoteRes = await fetch(linkRequestUrl(conn.endpointUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": requestId,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
      redirect: "error",
    });
    if (!remoteRes.ok && remoteRes.status !== 202) {
      const errBody = (await remoteRes.json().catch(() => null)) as { error?: string } | null;
      throw new DomainError(errBody?.error ?? "LINK_REQUEST_FAILED", 502);
    }

    return ok(
      {
        status: "pending",
        remoteInstanceId: remoteId,
        remotePublicBaseUrl: hello.publicBaseUrl ?? probeBase,
        connection: projectConnectionView(pending),
      },
      requestId,
    );
  } catch (err) {
    return mapRouteError(err, requestId);
  }
}
